import assert from "node:assert/strict";
import fs from "node:fs";
import { runInNewContext } from "node:vm";
import { issueRelay, relayUsage } from "../supabase/functions/sonora-turn/relay.mjs";
import { liveApi, relayCandidate, relayConfig, relayDescription } from "../src/cloud-live.mjs";

const testId = crypto.randomUUID();
const account = "a".repeat(32);
const env = {
  SUPABASE_URL: "https://test.invalid", SUPABASE_ANON_KEY: "public-test",
  SUPABASE_SERVICE_ROLE_KEY: "private-test", SONORA_CF_ACCOUNT_ID: account,
  SONORA_CF_ANALYTICS_TOKEN: "counter-test", SONORA_TURN_KEY_ID: "c".repeat(32),
  SONORA_TURN_KEY_TOKEN: "issuer-test",
};
const server = { urls: ["turns:turn.cloudflare.com:443?transport=tcp"], username: "temp", credential: "short" };
const metric = (egressBytes) => [{ sum: { egressBytes } }];
const stats = (turn, sfu) => ({ data: { viewer: { accounts: [{ accountTag: account, turn, sfu }] } } });
assert.equal(relayUsage(stats([], []), account), 0);
for (const invalid of [null, { errors: [{}] }, stats([], null), stats(metric(-1), []), stats([{}], [])])
  assert.throws(() => relayUsage(invalid, account));
assert.throws(() => relayUsage(stats([], []), "other"));

async function verify({ expected, origin = "https://voice.lunapaper.app", status = "reserved", meter = stats([], []) }) {
  let attempts = 0;
  const body = { instance: testId, ticket: testId, room: testId, ttl: 60000, actor_id: "fake" };
  const request = new Request("https://test.invalid/sonora-turn", {
    method: "POST", headers: { origin, authorization: "Bearer example" }, body: JSON.stringify(body),
  });
  const reply = await issueRelay(request, (name) => env[name], async (url, options) => {
    if (url.endsWith("/auth/v1/user")) return Response.json({ id: testId });
    if (url.endsWith("/rpc/sonora_reserve_turn")) {
      assert.equal(JSON.parse(options.body).actor_id, testId);
      return Response.json(status);
    }
    if (url.endsWith("/graphql")) return Response.json(meter);
    assert.ok(url.startsWith("https://rtc.live.cloudflare.com/v1/turn/keys/"));
    attempts++;
    assert.equal(JSON.parse(options.body).ttl, 600);
    return Response.json({ iceServers: [{ urls: ["stun:example.invalid"] }, server] });
  });
  assert.equal(reply.status, expected);
  assert.equal(attempts, expected === 200 ? 1 : 0);
  assert.equal(reply.headers.get("cache-control"), "no-store");
  const text = await reply.text();
  assert.doesNotMatch(text,/issuer-test|counter-test|private-test/);
  if (expected === 200) assert.deepEqual(JSON.parse(text), { iceServers:[server], ttl:600 });
}
await verify({expected:403,origin:"https://voice.lunapaper.app.invalid"});
await verify({expected:403,status:"not_member"});
await verify({expected:429,status:"rate"});
await verify({expected:429,status:"quota"});
await verify({expected:503,meter:{errors:[{message:"quota unknown"}]}});
await verify({expected:429,meter:stats(metric(19_000_000_000),metric(1_000_000_000))});
await verify({expected:200,meter:stats(metric(19_999_999_999),[])});

assert.equal(relayConfig([server]).iceTransportPolicy, "relay");
for (const urls of [[],["stun:stun.cloudflare.com:3478"],["turn:turn.cloudflare.com.evil:3478?transport=udp"]])
  assert.throws(() => relayConfig([{...server,urls}]));
const local = "candidate:1 1 udp 10 192.168.2.10 6543 typ host";
const relay = "candidate:2 1 udp 15 192.0.2.123 49555 typ relay raddr 198.51.100.2 rport 5555";
assert.equal(relayCandidate(local),"");
const description=relayDescription({type:"offer",sdp:["v=0","a="+local,"a="+relay,"a=remote-candidates:1 192.168.2.10 6543",""].join("\r\n")});
assert.match(description.sdp,/typ relay/);
assert.doesNotMatch(description.sdp,/192\.168|198\.51|typ host|5555/);

// A missing relay must stop before mic permission or construction of a peer connection.
const read=(name)=>fs.readFileSync(new URL("../src/"+name+".js", import.meta.url),"utf8");
const makeSession=runInNewContext(read("turns")+"\n"+read("voice-session")+"\ncreateDuplex");
for (const [status, final] of [[429, "relayLimit"], [503, "relayUnavailable"]]) {
  const api=liveApi({functions:{invoke: async () => ({error:{context:{status}}})}},async()=>{});
  const states=[];
  let mediaAttempted=false;
  const forbidden=()=>{ mediaAttempted=true; throw Error("unexpected direct call"); };
  const session=makeSession({
    prepareRelay:()=>api.relay({key:testId,subject:"sonora-call:"+testId}),
    worklet:forbidden,openInput:forbidden,connect:forbidden,notify:(state)=>states.push(state),
  });
  await session.start();
  assert.equal(mediaAttempted,false);
  assert.deepEqual(states,["checkingRelay",final]);
}
console.log("Verified protected TURN issuance, traffic limits, relay-only signaling and fail-closed microphone access.");
