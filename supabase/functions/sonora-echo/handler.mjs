// The browser never receives a sponsor's credential. Only accept translation
// grants, never an OpenAI project key, an arbitrary URL, model or client event.
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const locales = new Set("zh en ja ko es pt fr de it ru hi id vi".split(" "));
const grant = /^ek_[A-Za-z0-9._-]{6,2045}$/;
const safeErrors = new Set(["denied","input","expired","duplicate","window","full","limit","rate","missing","upstream","unavailable"]);
const encoder = new TextEncoder();
/** @returns {never} */
function reject(reason) { throw Error(reason); }
const encode = bytes => {
  let result = "";
  for(let i=0;i<bytes.length;i+=8192) result += String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(result);
};
const decode = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

// Bind the sealed grant to its random share ID. A database dump alone cannot use it.
async function sealKey(get) {
  const key = decode(get("SONORA_ECHO_SEAL"));
  if (key.length !== 32) reject("unavailable");
  return crypto.subtle.importKey("raw", key, "AES-GCM", false, ["encrypt","decrypt"]);
}
async function wrap(get,id,value) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:encoder.encode(id)},await sealKey(get),encoder.encode(value));
  return encode(Uint8Array.from([...iv,...new Uint8Array(bytes)]));
}
async function unwrap(get,id,value) {
  const data=decode(value);
  const secret=await crypto.subtle.decrypt({name:"AES-GCM",iv:data.slice(0,12),additionalData:encoder.encode(id)},await sealKey(get),data.slice(12));
  const token=new TextDecoder().decode(secret);
  if(!grant.test(token)) reject("expired");
  return token;
}

// Wait for session.updated before supplying any audio. Send finite, paced
// 24 kHz mono PCM16 and drain the last words before closing the socket.
export function streamClip(connect, token, language, audio, captions, onInput, deadline = Infinity) {
  return new Promise((resolve, fail) => {
    if (audio && (!Number.isSafeInteger(deadline) || Date.now()+audio.byteLength/48>=deadline))
      return fail(Error("expired"));
    const socket=connect(token);
    let original="",translated="",offset=0,started=false,closed=false,done=false,tick;
    const timeout=setTimeout(()=>stop(false),Math.min(audio ? audio.byteLength/48+19000 : 8500,deadline-Date.now()));
    function stop(ok) {
      if(done)return;
      done=true;
      clearTimeout(timeout);clearTimeout(tick);
      try { socket.close(); } catch {}
      if(ok)resolve({original:original.trim(), translated:translated.trim()});
      else fail(Error(Date.now()>=deadline ? "expired" : "upstream"));
    }
    function emit(type,fields={}) { socket.send(JSON.stringify({type,...fields})); }
    function pump() {
      if(done)return;
      if(Date.now()>=deadline)return stop(false);
      try {
        if(offset>=audio.length){closed=true;emit("session.close");return;}
        const chunk=audio.subarray(offset,offset+4800);
        emit("session.input_audio_buffer.append",{audio:encode(chunk)});
        if(offset===0)onInput();
        offset+=chunk.length;
        tick=setTimeout(pump,chunk.length/48);
      }catch{stop(false)}
    }
    socket.onerror=socket.onclose=()=>stop(false);
    socket.onmessage=event=>{
      if(done)return;
      try {
        const e=JSON.parse(event.data);
        if(e.type==="session.created"){
          if(e.session?.model&&!e.session.model.startsWith("gpt-realtime-translate"))return stop(false);
          const config={output:{language}};
          if(captions)config.input={transcription:{model:"gpt-realtime-whisper"}};
          emit("session.update",{session:{audio:config}});
        }else if(e.type==="session.updated"&&!started){
          started=true;
          if(!audio)return stop(true);
          pump();
        }else if(e.type==="session.input_transcript.delta"&&typeof e.delta==="string")original+=e.delta;
        else if(e.type==="session.output_transcript.delta"&&typeof e.delta==="string")translated+=e.delta;
        else if(e.type==="session.closed")return stop(closed&&!!translated.trim()&&(!captions||!!original.trim()));
        else if(e.type==="error"||e.type==="session.error")return stop(false);
        if(original.length>12000||translated.length>12000)stop(false);
      }catch{stop(false)}
    };
  });
}
export function encodeClip(bytes, Encoder) {
  const pcm=new Int16Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/2);
  const mp3=new Encoder(1,24000,48),result=[];
  for(let i=0;i<pcm.length;i+=1152)result.push(...mp3.encodeBuffer(pcm.subarray(i,i+1152)));
  result.push(...mp3.flush());
  return encode(Uint8Array.from(result));
}
async function boundedBody(req, limit) {
  if(Number(req.headers.get("content-length"))>limit||!req.body)reject("input");
  const reader=req.body.getReader(),chunks=[];
  let size=0;
  for(;;){
    const {done,value}=await reader.read();
    if(done)break;
    size+=value.length;
    if(size>limit){await reader.cancel();reject("input")}
    chunks.push(value);
  }
  const bytes=new Uint8Array(size);let i=0;
  for(const chunk of chunks){bytes.set(chunk,i);i+=chunk.length}
  return bytes;
}

export async function handleEcho(req,{get,request,connect,Encoder}) {
  const origin=req.headers.get("origin");
  const headers={
    "Cache-Control":"no-store","Vary":"Origin","Access-Control-Allow-Methods":"POST, OPTIONS",
    "Access-Control-Allow-Headers":"authorization, apikey, x-client-info, content-type, x-sonora",
  };
  const respond=(status,body)=>Response.json(body,{status,headers});
  if(origin&&origin!=="https://voice.lunapaper.app"&&!/^http:\/\/(127\.0\.0\.1|localhost):\d{1,5}$/.test(origin))
    return respond(403,{error:"origin"});
  if(origin)headers["Access-Control-Allow-Origin"]=origin;
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
  if(req.method!=="POST")return respond(405,{error:"method"});
  const auth=req.headers.get("authorization");
  if(!auth?.startsWith("Bearer "))return respond(401,{error:"auth"});
  try {
    const base=get("SUPABASE_URL");
    const api=JSON.parse(get("SUPABASE_PUBLISHABLE_KEYS")||"{}").default??get("SUPABASE_ANON_KEY");
    const secret=JSON.parse(get("SUPABASE_SECRET_KEYS")||"{}").default??get("SUPABASE_SERVICE_ROLE_KEY");
    if(!base||!api||!secret)reject("unavailable");
    const user=await request(base+"/auth/v1/user",{headers:{apikey:api,Authorization:auth},signal:AbortSignal.timeout(5800),redirect:"error"});
    if(!user.ok)return respond(401,{error:"auth"});
    const {id:actor}=await user.json();
    if(!uuid.test(actor))reject("denied");
    const meta=req.headers.get("x-sonora");
    if(meta&&meta.length>300)reject("input");
    let input;
    try{input=JSON.parse(meta||new TextDecoder().decode(await boundedBody(req,4800)))}catch{reject("input")}
    const {op,id}=input||{};
    if(op!=="mine"&&(!uuid.test(id)||typeof id!=="string"))reject("input");
    const call=async (action,args={})=>{
      const h={apikey:secret,"Content-Type":"application/json"};
      if(secret.startsWith("eyJ"))h.Authorization="Bearer "+secret;
      const r=await request(base+"/rest/v1/rpc/sonora_echo_action",{
        method:"POST",headers:h,redirect:"error",signal:AbortSignal.timeout(9500),
        body:JSON.stringify({op:action,actor_id:actor,sid:id??null,args}),
      });
      const data=await r.json();
      if(!r.ok)reject(safeErrors.has(data?.message)?data.message:"unavailable");
      return data;
    };
    if(op==="mine"||op==="stop")return respond(200,await call(op));
    const {lang}=input;
    if(!locales.has(lang))reject("input");
    if(op==="renew")reject("denied");
    if(op==="create"){
      const {token,ms,expires,until,left}=input;
      if(typeof token!=="string"||!grant.test(token)||!Number.isSafeInteger(expires)||expires<=Date.now()+10000)reject("expired");
      const alias=String(input.alias??"").trim();
      if(alias.length>16||/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]|(?:sk-|ek_|sb_secret_)/i.test(alias))reject("input");
      if(![600000,1800000,3600000,7200000].includes(ms)||!Number.isSafeInteger(left)||
         left<ms||!Number.isSafeInteger(until)||until<=Date.now()+10000)reject("limit");
      const seal=await wrap(get,id,token);
      // A bogus grant must not create a public notice. This handshake sends no audio.
      await streamClip(connect,token,lang,null,true);
      return respond(200,await call(op,{seal,alias,lang,ms,left,expires,until}));
    }
    const thank=op==="thank";
    if(!meta||(!thank&&op!=="translate"))reject("input");
    const audio=await boundedBody(req,thank?384000:4320000);
    if(audio.length<19200||audio.length%2)reject("input");
    const ms=Math.ceil(audio.length/48),job=crypto.randomUUID();
    const reservation=await call(op,{job,ms});
    let unused=true;
    try{
      const token=await unwrap(get,id,reservation.seal);
      const output=thank?reservation.lang:lang;
      const {original,translated}=await streamClip(connect,token,output,audio,thank,()=>{unused=false},reservation.deadline);
      if(!thank){
        await call("finish",{job});
        return respond(200,{text:translated});
      }
      const country=/^[A-Z]{2}$/.test(input.country)?input.country:null;
      const result=await call("finish",{job,lang,country,original:original.slice(0,600),
        translated:translated.slice(0,600),audio:encodeClip(audio,Encoder)});
      return respond(200,result);
    }catch(error){
      await call("fail",{job,unused}).catch(()=>{});
      throw Error(error.message==="expired"?"expired":"upstream");
    }
  }catch(error){
    const code=safeErrors.has(error.message)?error.message:"unavailable";
    return respond(code==="upstream"?502:code==="unavailable"?503:code==="rate"?429:400,{error:code});
  }
}
