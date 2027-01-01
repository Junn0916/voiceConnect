import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const migration = readFileSync(new URL("../supabase/migrations/20270101040705_gameranking_private_schema.sql", import.meta.url), "utf8");
try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create role authenticator;
    create schema sonora_private;
    create table public.sonora_posts(id integer);
    create table sonora_private.sponsors(id integer);
    grant select on public.sonora_posts to anon, authenticated;
    grant usage on schema sonora_private to service_role;
    grant select on sonora_private.sponsors to service_role;
  `);
  await db.exec("begin;\n" + migration + "\ncommit;");
  await db.exec(`
    set role gameranking_owner;
    create table gameranking.probe(id integer);
    create function gameranking.test_value() returns int language sql as 'select 1';
    insert into gameranking.probe values (1);
  `);
  assert.equal((await db.query("select * from gameranking.probe")).rows[0].id, 1);
  for (const sql of [
    "select * from public.sonora_posts",
    "select * from sonora_private.sponsors",
    "insert into public.sonora_posts values (2)",
    "create table public.test_leak(id int)",
  ]) await assert.rejects(db.exec(sql), /permission denied/);
  for (const role of ["anon", "authenticated", "authenticator", "service_role"]) {
    await db.exec("reset role; set role " + role);
    await assert.rejects(db.exec("select * from gameranking.probe"), /permission denied/);
    await assert.rejects(db.exec("create table gameranking.test_leak(id int)"), /permission denied/);
    await assert.rejects(db.exec("select gameranking.test_value()"), /permission denied/);
    if (role === "service_role") await db.query("select * from sonora_private.sponsors");
    if (role === "anon" || role === "authenticated") await db.query("select * from public.sonora_posts");
  }
  await db.exec("reset role");
  const { rows } = await db.query(`
    select has_function_privilege('anon','gameranking.test_value()', 'EXECUTE') as automatic,
      pg_has_role('authenticated','gameranking_owner','SET') as member,
      pg_has_role('gameranking_owner','authenticated','SET') as reverse
  `);
  assert.deepEqual(rows[0], { automatic: false, member: false, reverse: false });
  console.log("Verified GameRanking isolation, private defaults and unchanged Sonora access.");
} finally {
  await db.close();
}
