// Offline contract tests. These never create real users or contact Supabase.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createForum } from "../src/forum.mjs";
import { liveApi, createCloudLobby } from "../src/cloud-live.mjs";
import { Mp3Encoder } from "@breezystack/lamejs";

const success = (data) => ({ data, error: null });
let session = null;
let identities = 0;
const events = [];
const bucket = {
  async upload(key, data, options) {
    assert.equal(options.upsert, false);
    assert.equal(options.contentType, "audio/mpeg");
    events.push(["upload", key]);
    return success({});
  },
  async remove(paths) { events.push(["discard", paths]); return success([]); },
};
const client = {
  storage: { from(name) { assert.equal(name, "sonora-voices"); return bucket; } },
  auth: {
    getSession: async () => success({ session }),
    async signInAnonymously() {
      identities++;
      session = { user: { id: "fixture" } };
      return success({ session });
    },
  },
  from(name) {
    assert.equal(name, "sonora_posts");
    return {
      select(fields) {
        assert.ok(!fields.includes("user_id"));
        assert.equal(fields.includes("sonora_authors"), !!session);
        return this;
      },
      eq(column, value) {
        assert.equal(column, "seed");
        assert.equal(value, false);
        return this;
      },
      gt(column, value) { this.after = value; return this; },
      order() { return this; },
      limit(count) {
        return success(Array.from({ length: this.after === 0 ? count : 1 },
          (_, index) => ({ position: this.after + index + 1 })));
      },
      insert: async () => ({ error: new Error("blocked") }),
    };
  },
};
const forum = createForum(client);
assert.equal((await forum.list()).length, 501);
assert.equal(identities, 0);
await Promise.all([forum.identify(), forum.identify()]);
assert.equal(identities, 1);
await forum.list();
await assert.rejects(forum.publish({ id: "temporary" }, new Blob()), /blocked/);
assert.deepEqual(events, [["upload", "temporary.mp3"], ["discard", ["temporary.mp3"]]]);

const encoder = new Mp3Encoder(1, 24000, 48);
const silent = encoder.encodeBuffer(new Int16Array(24000 * 90));
assert.ok(silent.byteLength + encoder.flush().byteLength < 560000);

const lobbyCalls = [];
const api = liveApi({
  async rpc(name, args) {
    assert.equal(name, "sonora_live");
    lobbyCalls.push(args);
    return success({ type: "gone" });
  },
}, forum.identify);
await api.action({ type: "join", key: "ticket" });
await api.action({ type: "cancel", key: "ticket" });
assert.equal(lobbyCalls[0].instance, lobbyCalls[1].instance);
assert.equal(lobbyCalls[0].target, "ticket");
assert.ok(!("host" in lobbyCalls[0]) && !("guest" in lobbyCalls[0]));

const received = [];
const sent = [];
let result;
const waiting = { type: "waiting", entry: { key: "one", title: "Test" } };
const matched = { type: "matched", guest: false, entry: { ...waiting.entry, subject: "sonora-call:test" } };
let browsingLive = true;
const lobby = createCloudLobby({
  async list() { return [waiting.entry, { key: "two" }]; },
  async action(m) { sent.push(m); return result; },
}, (msg) => received.push(msg), () => browsingLive);
result = waiting;
await lobby.send({ type: "create" });
assert.deepEqual(received.at(-1).entries, [{ key: "two" }]);
// While reading Posts, a match must still reach the waiting card without reopening Live.
browsingLive = false;
const beforeMatch = received.length;
result = matched;
lobby.changed({ eventType: "DELETE", old: { key: "one" } });
await new Promise((done) => setImmediate(done));
assert.deepEqual(received.slice(beforeMatch), [matched]);
assert.deepEqual(sent.at(-1), { type: "pulse", key: "one" });
browsingLive = true;
await lobby.load();
assert.deepEqual(received.at(-1).entries, [{ key: "two" }]);
await lobby.send({ type: "cancel" });
assert.deepEqual(sent.at(-1), { type: "cancel", key: "one" });
let resolve;
result = new Promise((done) => { resolve = done; });
const pending = lobby.send({ type: "join", key: "one" });
await lobby.send({ type: "cancel" });
resolve(matched);
await pending;
assert.equal(received.filter((v) => v.type === "matched").length, 1);
assert.deepEqual(sent.at(-1), { type: "cancel", key: "one" });

const source = readFileSync(new URL("../src/cloud-live.mjs", import.meta.url), "utf8");
assert.ok(source.includes("private: true"));
assert.doesNotMatch(source, /\.upload\(|\.storage\b|\.insert\(|\.sendFrame\(/);
console.log("Verified guest reads, upload cleanup, clip size, invitation ownership and late match cancellation.");
