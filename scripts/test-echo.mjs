import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { Mp3Encoder } from "@breezystack/lamejs";
import { handleEcho } from "../supabase/functions/sonora-echo/handler.mjs";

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
  await db.exec("set role service_role");
  const create = {
    op: "create",
    id: sid,
    ms: 10800000,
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
  assert.equal((await invoke(owner, create)).allowance, 10800000);
  assert.equal((await invoke(owner, { ...create, id: uid() })).error, "window");
  assert.equal((await invoke(guest, { ...create, op: "renew" })).error, "denied");
  assert.equal((await invoke(owner, { ...create, op: "renew" })).spent, 0);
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
  assert.equal((await rpc("mine", owner, null)).shares[0].spent, 10800000);
  assert.equal((await invoke(owner, { op: "stop", id: sid })).stopped, true);
  assert.equal((await db.query("select sealed from sonora_private.sponsors")).rows[0].sealed, null);
  assert.equal((await db.query("select * from public.sonora_echo_audio")).rows.length, 0);
  await db.exec("set role anon");
  assert.equal((await db.query("select * from public.sonora_shares")).rows.length, 0);
  console.log(
    "World Echoes: limits, audience, replay, immutable identity, RLS, MP3, grants and concurrent reservations passed.",
  );
} finally {
  await db.close();
}
