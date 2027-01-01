import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { Mp3Encoder } from "@breezystack/lamejs";
import { handleEcho, streamClip } from "../supabase/functions/sonora-echo/handler.mjs";

const db = new PGlite(),
  uid = () => crypto.randomUUID();
const sid = uid(),
  owner = uid(),
  guest = uid(),
  second = uid();
const token = "ek_fake-translation-only";
const env = {
  SUPABASE_URL: "https://test.invalid",
  SUPABASE_ANON_KEY: "public",
  SUPABASE_SERVICE_ROLE_KEY: "server",
  SONORA_ECHO_SEAL: Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64"),
};
const get = (k) => env[k];
let sent = 0;
const connect = (secret) => {
  assert.equal(secret, token);
  const publish = (data) => queueMicrotask(() => sock.onmessage({ data: JSON.stringify(data) }));
  const sock = {
    close() {},
    send(data) {
      const event = JSON.parse(data);
      if (event.type === "session.update") publish({ type: "session.updated" });
      if (event.type === "session.input_audio_buffer.append") sent += atob(event.audio).length;
      if (event.type === "session.close") {
        publish({ type: "session.input_transcript.delta", delta: "Gracias." });
        publish({ type: "session.output_transcript.delta", delta: "谢谢。" });
        publish({ type: "session.closed" });
      }
    },
  };
  publish({ type: "session.created", session: { model: "gpt-realtime-translate" } });
  return sock;
};
const rpc = async (op, who, id, args = {}) =>
  (
    await db.query("select public.sonora_echo_action($1,$2,$3,$4) as result", [
      op,
      who,
      id,
      JSON.stringify(args),
    ])
  ).rows[0].result;
async function invoke(who, body, bytes, fn = connect) {
  const headers = { Origin: "https://voice.lunapaper.app", Authorization: "Bearer test" };
  if (bytes) headers["x-sonora"] = JSON.stringify(body);
  const request = async (url, options) => {
    if (url.endsWith("/auth/v1/user")) return Response.json({ id: who });
    assert.equal(options.headers.apikey, "server");
    const { op, actor_id, sid, args } = JSON.parse(options.body);
    try {
      return Response.json(await rpc(op, actor_id, sid, args));
    } catch (e) {
      return Response.json({ message: e.message }, { status: 400 });
    }
  };
  const response = await handleEcho(
    new Request("https://test.invalid/", {
      method: "POST",
      headers,
      body: bytes ? new Uint8Array(bytes) : JSON.stringify(body),
    }),
    { get, request, connect: fn, Encoder: Mp3Encoder },
  );
  const result = await response.json();
  assert.doesNotMatch(JSON.stringify(result), /ek_|sealed|actor|server/);
  return result;
}
try {
  await db.exec(
    "create role anon;create role authenticated;create role service_role bypassrls;create schema sonora_private;create publication supabase_realtime;create schema cron;create function cron.schedule(text,text,text) returns int language sql as $$ select 1 $$;",
  );
  await db.exec(
    readFileSync(
      new URL("../supabase/migrations/20261231093601_sonora_world_echoes.sql", import.meta.url),
      "utf8",
    ),
  );
  await db.exec(readFileSync(
    new URL("../supabase/migrations/20261231103242_sonora_two_hour_shares.sql", import.meta.url), "utf8",
  ));
  await db.exec(`
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('test.actor',true),'')::uuid
    $$;
    grant usage on schema sonora_private to authenticated;
  `);
  await db.exec(readFileSync(
    new URL("../supabase/migrations/20270101041025_sonora_echo_room_lifetime.sql", import.meta.url), "utf8",
  ));
  await db.exec("set role service_role");
  const create = {
    op: "create",
    id: sid,
    ms: 7200000,
    left: 10800000,
    token,
    alias: "Test",
    lang: "zh",
    expires: Date.now() + 7100000,
    until: Date.now() + 80000000,
  };
  assert.equal((await invoke(owner, { ...create, token: "sk-rejected" })).error, "expired");
  assert.equal((await invoke(owner, { ...create, left: 3599999 })).error, "limit");
  assert.equal((await invoke(owner, { ...create, ms: 10800001, left: 20000000 })).error, "limit");
  const noCall = () => assert.fail("invalid shares cannot start a translation session");
  assert.equal((await invoke(owner, { ...create, ms: 10800000 }, null, noCall)).error, "limit");
  assert.equal((await invoke(owner, { ...create, ms: 7200001 }, null, noCall)).error, "limit");
  const created = await invoke(owner, create);
  assert.equal(created.allowance, 7200000);
  assert.equal(Date.parse(created.authorized_until), create.expires);
  assert.equal((await invoke(owner, { ...create, id: uid() })).error, "window");
  assert.equal((await invoke(guest, { ...create, op: "renew" })).error, "denied");
  assert.equal((await invoke(owner, { ...create, op: "renew" }, null, noCall)).error, "denied");
  await assert.rejects(rpc("renew", owner, sid, {seal:"p".repeat(80)}), /denied/);
  await assert.rejects(rpc("create", uid(), uid(), {
    ...create, seal:"p".repeat(80), ms:10800000,
  }), /limit/);
  await assert.rejects(streamClip(noCall, token, "zh", new Uint8Array(48000), false,
    () => {}, Date.now()+250), /expired/);
  assert.equal((await invoke(guest, { op: "stop", id: sid })).error, "denied");
  const makeEcho = { op: "thank", id: sid, country: "ES", lang: "es" };
  assert.equal((await invoke(guest, makeEcho, 384002)).error, "input");
  assert.equal((await invoke(owner, makeEcho, 19200)).error, "denied");
  assert.equal(
    (
      await invoke(guest, makeEcho, 19200, () => {
        throw Error("failed before upload");
      })
    ).error,
    "upstream",
  );
  assert.equal((await rpc("mine", owner, null)).shares[0].spent, 0);
  const results = await Promise.all([invoke(guest, makeEcho, 19200), invoke(guest, makeEcho, 19200)]);
  assert.equal(results.filter((x) => x.error === "duplicate").length, 1, JSON.stringify(results));
  assert.equal(results.filter((x) => x.id).length, 1);
  assert.equal(sent, 19200);
  assert.equal((await invoke(second, { ...makeEcho, op: "translate" }, 19200)).text, "谢谢。");
  assert.equal((await rpc("mine", owner, null)).shares[0].spent, 800);
  assert.deepEqual((await rpc("mine", guest, null)).sent, [sid]);
  for (const role of ["anon", "authenticated"]) {
    await db.exec("set role " + role);
    await assert.rejects(rpc("mine", owner, null), /permission denied/);
    await assert.rejects(db.query("select * from sonora_private.sponsors"), /permission denied/);
    await assert.rejects(db.query("update public.sonora_shares set spent=0"), /permission denied/);
    const { rows } = await db.query(
      "select original,translated,length(audio) as size from public.sonora_echoes join public.sonora_echo_audio using(id)",
    );
    assert.equal(rows.length, 1);
    assert.equal(rows[0].original, "Gracias.");
    assert.ok(rows[0].size > 1000);
  }
  await db.exec("reset role");
  await db.query(
    "insert into sonora_private.echo_jobs(id,share_id,actor,echo,ms,status) select gen_random_uuid(),$1,gen_random_uuid(),true,500,'done' from generate_series(1,98)",
    [sid],
  );
  await db.exec("set role service_role");
  const claims = await Promise.allSettled(
    [0, 1].map(() => rpc("thank", uid(), sid, { job: uid(), ms: 8000 })),
  );
  assert.equal(claims.filter((x) => x.status === "fulfilled").length, 1);
  await db.exec("update public.sonora_shares set spent=allowance-500");
  const uses = await Promise.allSettled(
    [0, 1].map(() => rpc("translate", uid(), sid, { job: uid(), ms: 500 })),
  );
  assert.equal(uses.filter((x) => x.status === "fulfilled").length, 1);
  assert.equal((await rpc("mine", owner, null)).shares[0].spent, 7200000);
  assert.equal((await invoke(uid(), { ...makeEcho, op: "translate" }, 19200, noCall)).error, "limit");
  // A channel remains readable after its grant expires, but can never start another paid request.
  const other = uid(), share = uid();
  const short = await invoke(other, {...create, id:share, ms:600000, expires:Date.now()+20000000});
  assert.equal(Date.parse(short.authorized_until)-Date.parse(short.created_at), 7200000);
  assert.equal((await invoke(uid(), {...makeEcho,id:share},19200)).id?.length,36);
  await db.query("update public.sonora_shares set authorized_until=now()-interval '1 second' where id=$1",[share]);
  for (const op of ["thank","translate"])
    assert.equal((await invoke(uid(), {...makeEcho,id:share,op},19200,noCall)).error,"expired");
  const closed = (await rpc("mine",other,null)).shares[0];
  assert.equal(closed.settled,true);
  assert.equal(closed.spent,400);
  assert.equal(closed.voices,1);
  assert.equal((await invoke(other,{...create,id:share,op:"renew"})).error,"denied");
  await db.exec("set role anon");
  const replay = await db.query(
    "select length(audio) as size from public.sonora_echoes join public.sonora_echo_audio using(id) where share_id=$1",
    [share],
  );
  assert.ok(replay.rows[0].size > 1000);
  // Only the sponsor's hosting tab may close the globe. The resulting
  // tombstone must reject new and already in-flight thanks, never translations.
  const host = uid(), room = uid(), instance = uid(), late = uid(), job = uid();
  const control = async (actor, op, tab=instance, id=room) => {
    await db.exec("set role authenticated");
    await db.query("select set_config('test.actor',$1,false)", [actor]);
    const result = await db.query("select public.sonora_echo_room($1,$2,$3) as state",[op,tab,id]);
    return result.rows[0].state;
  };
  await assert.rejects(db.query("select public.sonora_echo_room('leave',$1,$2)",[instance,share]), /permission denied/);
  await db.exec("set role service_role");
  const pledge = await invoke(host,{...create,id:room});
  assert.equal(await control(host,"enter"),"open");
  assert.equal(await control(guest,"leave"),"closed");
  assert.equal(await control(host,"leave",uid()),"busy");
  assert.equal(await control(host,"pulse"),"open");
  await assert.rejects(db.query("select sonora_private.close_echo_room($1,false)",[room]), /permission denied/);
  await db.exec("set role service_role");
  const clip = await invoke(guest,{...makeEcho,id:room},19200);
  assert.ok(clip.id);
  await rpc("thank",late,room,{job,ms:400});
  assert.equal(await control(host,"leave"),"closed");
  assert.equal(await control(host,"enter"),"closed");
  assert.equal(await control(host,"leave"),"closed");
  await db.exec("set role service_role");
  await assert.rejects(rpc("finish",late,room,{job,lang:"zh",audio:"x".repeat(400),original:"a",translated:"b"}),/expired/);
  await rpc("fail",late,room,{job,unused:false});
  assert.equal((await invoke(uid(),{...makeEcho,id:room},19200,noCall)).error,"expired");
  assert.equal((await db.query("select * from public.sonora_echoes where share_id=$1",[room])).rows.length,0);
  assert.equal((await db.query("select * from public.sonora_echo_audio where id=$1",[clip.id])).rows.length,0);
  const state = (await rpc("mine",host,null)).shares[0];
  assert.ok(state.room_closed && !state.stopped && !state.settled);
  assert.equal(state.voices,0);
  assert.equal(state.spent,800);
  for (const key of ["authorized_until","ends_at","allowance"]) assert.equal(state[key],pledge[key]);
  assert.equal((await invoke(guest,{op:"translate",id:room,lang:"zh"},19200)).text,"谢谢。");
  assert.equal((await rpc("mine",host,null)).shares[0].spent,1200);
  assert.equal((await invoke(host,{op:"stop",id:room})).stopped,true);
  const lost = uid(), gone = uid();
  await invoke(lost,{...create,id:gone});
  assert.equal(await control(lost,"enter",instance,gone),"open");
  await db.exec("reset role");
  await db.query("select sonora_private.close_echo_room($1,true)",[gone]);
  assert.equal(await control(lost,"pulse",instance,gone),"open");
  await db.exec("reset role");
  await db.query("update sonora_private.sponsors set room_until=now()-interval '1 second' where share_id=$1",[gone]);
  await db.exec("set role service_role");
  assert.equal((await invoke(guest,{...makeEcho,id:gone},19200,noCall)).error,"expired");
  await db.exec("reset role");
  await db.query("select sonora_private.close_echo_room($1,true)",[gone]);
  assert.equal(await control(lost,"pulse",instance,gone),"closed");
  await db.exec("set role service_role");
  assert.equal((await invoke(guest,{op:"translate",id:gone,lang:"zh"},19200)).text,"谢谢。");
  await invoke(lost,{op:"stop",id:gone});
  console.log("World Echoes: host-only exit, cascade, timeout, late delivery and continued translation verified.");
  await db.exec("set role service_role");
  await invoke(other,{op:"stop",id:share});
  assert.equal((await invoke(owner, { op: "stop", id: sid })).stopped, true);
  assert.equal((await db.query("select sealed from sonora_private.sponsors")).rows[0].sealed, null);
  assert.equal((await db.query("select * from public.sonora_echo_audio")).rows.length, 0);
  await db.exec("set role anon");
  assert.equal((await db.query("select * from public.sonora_shares")).rows.length, 0);
  console.log(
    "World Echoes: two-hour cap, non-renewable expiry, replay, RLS, MP3 and concurrent reservations passed.",
  );
} finally {
  await db.close();
}
