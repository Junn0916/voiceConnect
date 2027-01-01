// Use the actual hosted matching function and fake authenticated users in an
// isolated Postgres instance. These tests never contact a public lobby.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const migration = name => readFileSync(new URL("../supabase/migrations/" + name + ".sql", import.meta.url), "utf8");
const uuid = () => crypto.randomUUID();
const people = Array.from({ length: 8 }, () => ({ id: uuid(), tab: uuid() }));
const [a,b,c,d,e,f] = people;
const count = async table => (await db.query("select count(*)::int as n from " + table)).rows[0].n;
async function act(person, operation, board=null, key=null, title=null, sample=null) {
  await db.query("select set_config('test.subject',$1,false)", [person.id]);
  const { rows } = await db.query("select public.sonora_live($1,$2,$3,$4,$5,$6) as reply",
    [operation,person.tab,key,board,title,sample]);
  return rows[0].reply;
}
const cancel = (person,ticket) => act(person,"cancel",null,ticket.entry.key);
const poll = (person,ticket) => act(person,"pulse",null,ticket.entry.key);

try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('test.subject',true),'')::uuid
    $$;
    create schema sonora_private;
    create publication supabase_realtime;
    create schema realtime;
    create table realtime.messages(extension text);
    create function realtime.topic() returns text language sql as $$select ''::text$$;
  `);
  for (const p of people) await db.query("insert into auth.users values ($1)",[p.id]);
  await db.exec(migration("20261226043632_sonora_live").split("-- Closed tabs")[0]);
  await db.exec("set role authenticated");
  const publicOffer = await act(a,"create",1,null,"Movie","b1-1");
  assert.equal(publicOffer.type,"waiting");
  await db.exec("reset role");
  await db.exec(migration("20270101042546_sonora_random_matching"));
  // Upgrade with an old unrestricted ticket and a normal public topic in flight.
  await db.exec("set role authenticated");
  const oldTicket = await act(f,"random");
  await db.exec("reset role");
  await db.exec(migration("20270101044051_sonora_random_language"));
  await db.exec("set role authenticated");
  const specific = await act(b,"random",null,null,"ja");
  assert.equal(specific.type,"waiting");
  const oldPeer = await act(c,"random");
  assert.equal(oldPeer.entry.key,oldTicket.entry.key);
  assert.equal(oldPeer.entry.language,null);
  await cancel(f,oldTicket);
  await cancel(b,specific);
  await db.exec("set role anon");
  await assert.rejects(act(b,"random"), /permission denied/);
  await db.exec("set role authenticated");
  await assert.rejects(db.query("select * from sonora_private.calls"), /permission denied/);
  assert.equal((await act(b,"random",10)).type,"invalid");
  assert.equal((await act(b,"random",-1)).type,"invalid");
  assert.equal((await act(a,"random")).type,"busy");
  const queued = await act(b,"random",1);
  assert.equal(queued.type,"waiting");
  assert.equal(queued.entry.random,true);
  assert.equal(queued.entry.board,1);
  assert.equal(queued.entry.subject,undefined);
  assert.equal((await act({...b,tab:uuid()},"random",1)).type,"busy");
  assert.equal((await act(c,"join",null,queued.entry.key)).type,"gone");
  assert.equal((await act(b,"join",null,publicOffer.entry.key)).type,"busy");
  const other = await act(c,"random",8);
  const global = await act(d,"random");
  assert.equal(other.type,"waiting");
  assert.equal(global.type,"waiting");
  assert.equal(global.entry.board,null);
  assert.equal(await count("public.sonora_offers"),1);
  const peer = await act(e,"random",1);
  assert.equal(peer.type,"matched");
  assert.equal(peer.guest,true);
  const host = await poll(b,queued);
  assert.equal(host.guest,false);
  assert.equal(host.entry.subject,peer.entry.subject);
  assert.match(peer.entry.subject,/^sonora-call:/);
  assert.deepEqual(Object.keys(peer.entry).sort(),["board","key","language","random","subject","title"]);
  assert.equal((await act({...c,tab:e.tab},"next",1,peer.entry.key)).type,"gone");
  assert.equal((await act({...e,tab:uuid()},"next",1,peer.entry.key)).type,"gone");
  assert.equal((await poll(e,peer)).type,"matched");
  const next = await act(e,"next",8,peer.entry.key);
  assert.equal(next.type,"waiting");
  assert.equal(next.entry.board,1);
  assert.notEqual(next.entry.key,peer.entry.key);
  assert.equal((await poll(b,host)).type,"gone");
  const previous = await act(b,"random",1);
  assert.equal(previous.type,"waiting","don't match the just-skipped peer");
  const third = await act(f,"random",1);
  assert.equal(third.type,"matched");
  assert.notEqual(third.entry.subject,host.entry.subject);
  assert.equal(await count("public.sonora_offers"),1);
  await cancel(f,third);
  await cancel(b,previous);
  await cancel(e,next);
  const globalMatch = await act(f,"random");
  assert.equal(globalMatch.entry.key,global.entry.key);
  assert.equal(globalMatch.entry.board,null);
  await cancel(d,global);
  const ordinary = await act(e,"join",null,publicOffer.entry.key);
  assert.equal(ordinary.type,"matched");
  assert.equal(ordinary.entry.random,undefined);
  assert.equal((await act(e,"next",null,ordinary.entry.key)).type,"gone");
  assert.equal((await poll(a,publicOffer)).type,"matched");
  await cancel(a,publicOffer);
  assert.equal(await count("public.sonora_offers"),0);
  await db.exec("reset role;update sonora_private.calls set host_until=now()-interval '1 second';set role authenticated");
  const fresh = await act(b,"random",8);
  assert.equal(fresh.type,"waiting");
  assert.notEqual(fresh.entry.key,other.entry.key);
  await cancel(b,fresh);
  const random = (actor,code,board=1) => act(actor,"random",board,null,code);
  for (const invalid of ["", "zh-CN","ja-JP","JA","other","ja,ko"]) {
    assert.equal((await random(a, invalid)).type,"invalid");
  }
  const japanese = await random(a,"ja"), korean = await random(b,"ko");
  const any = await random(c,null), globalJapanese = await random(d,"ja",null);
  for (const ticket of [japanese,korean,any,globalJapanese]) assert.equal(ticket.type,"waiting");
  assert.equal(await count("public.sonora_offers"),0);
  const jpPeer = await random(e,"ja");
  assert.equal(jpPeer.entry.key,japanese.entry.key);
  assert.equal((await poll(a,japanese)).entry.language,"ja");
  const changed = await act(e,"next",null,jpPeer.entry.key,"ko");
  assert.equal(changed.type,"waiting");
  assert.equal(changed.entry.language,"ja");
  assert.equal(changed.entry.board,1);
  const newPeer = await random(f,"ja");
  assert.equal(newPeer.entry.key,changed.entry.key);
  assert.equal(newPeer.entry.language,"ja");
  await cancel(e,newPeer);
  await cancel(b,korean);
  await cancel(c,any);
  await cancel(d,globalJapanese);
  const languages = JSON.parse(readFileSync(new URL("../src/languages.json",import.meta.url)));
  for (const code of Object.keys(languages)) {
    const request = await random(a,code,null);
    assert.equal(request.entry.language,code);
    assert.equal((await random(b,code,null)).entry.key,request.entry.key);
    await cancel(a,request);
  }
  console.log("Verified all conversation languages, unrestricted tickets, exact language and board scopes, and Next.");
  await db.exec("reset role");
  assert.equal(await count("sonora_private.calls"),0);
  console.log("Verified private random pools, exclusions, Next, tab ownership, expiry and topic compatibility.");
} finally {
  await db.close();
}
