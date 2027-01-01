// Offline contract tests. These never create real users or contact Supabase.
import assert from "node:assert/strict";
import { mock } from "node:test";
import { readFileSync } from "node:fs";
import { createForum } from "../src/forum.mjs";
import { liveApi, liveTransport, waitingTab, createCloudLobby } from "../src/cloud-live.mjs";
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
const endpoint = "https://test.invalid/rest/v1/rpc/sonora_live";
const liveRequests = liveTransport("https://test.invalid", (_, options) => options);
const transport = liveRequests.request;
const cancelRequest = {method: "POST", body: JSON.stringify({operation: "cancel", target: "ticket"})};
assert.equal(transport(endpoint, cancelRequest).keepalive, true);
assert.equal(transport(endpoint, {...cancelRequest, body: '{"operation":"pulse"}'}).keepalive, undefined);
assert.equal(transport(endpoint + "_other", cancelRequest).keepalive, undefined);
const instance = "sample-instance";
transport(endpoint, {method: "POST", headers: {"x-test": "ready"}, body: JSON.stringify({operation:"create", instance})});
assert.equal(liveRequests.cancel("not-this-tab", "ticket"), null);
const prepared = liveRequests.cancel(instance, "ticket");
assert.equal(prepared.keepalive, true);
assert.equal(prepared.headers.get("x-test"), "ready");
assert.deepEqual(JSON.parse(prepared.body), {operation:"cancel", instance, target:"ticket"});
assert.equal(liveRequests.cancel(instance, "ticket"), null);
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
await api.action({type:"random",board:1,language:"ja"});
assert.equal(lobbyCalls.at(-1).label,"ja");
await api.action({type:"random",board:null});
assert.equal(lobbyCalls.at(-1).label,null);
await api.action({type:"create",board:1,title:"Movie",language:"ja"});
assert.equal(lobbyCalls.at(-1).label,"Movie");

const received = [];
const sent = [];
let result;
const waiting = { type: "waiting", entry: { key: "one", title: "Test" } };
const listing = (key, ms) => ({ key, expires_at: new Date(Date.now() + ms).toISOString() });
const second = listing("two", 90000);
const matched = { type: "matched", guest: false, entry: { ...waiting.entry, subject: "sonora-call:test" } };
let browsingLive = true;
const lobby = createCloudLobby({
  async list() { return [listing("one", 90000), second]; },
  async action(m) { sent.push(m); return result; },
}, (msg) => received.push(msg), () => browsingLive);
result = waiting;
await lobby.send({ type: "create" });
assert.deepEqual(received.at(-1).entries, [second]);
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
assert.deepEqual(received.at(-1).entries, [second]);
await lobby.send({ type: "cancel" });
assert.deepEqual(received.at(-1).entries, [second], "late listing cannot restore a cancelled invitation");
assert.deepEqual(sent.at(-1), { type: "cancel", key: "one" });
let resolve;
result = new Promise((done) => { resolve = done; });
const pending = lobby.send({ type: "join", key: "one" });
await lobby.send({ type: "cancel" });
resolve(matched);
await pending;
assert.equal(received.filter((v) => v.type === "matched").length, 1);
assert.deepEqual(sent.at(-1), { type: "cancel", key: "one" });
lobby.pause();

// Simulate a tab disappearing without a DELETE, an active host renewing, and
// a stale HTTP response completing after a realtime removal.
mock.timers.enable({apis: ["Date", "setTimeout"], now: 1800000000000});
try {
  // Two tabs share a browser profile. An active tab must keep its invitation
  // while the other tab browses. A killed tab leaves only a short-lived marker.
  const held = new Set(), recovered = [];
  const locks = {
    async request(name, options, run) {
      if (options.ifAvailable && held.has(name)) return run(null);
      held.add(name);
      try { return await (run || options)({ name }); } finally { held.delete(name); }
    },
  };
  let marker = null;
  const storage = {
    getItem() { return marker; },
    setItem(_, text) { marker = text; },
    removeItem() { marker = null; },
  };
  const owner = waitingTab("first-tab", locks, storage);
  const visitor = waitingTab("next-tab", locks, storage);
  const cancel = async (...args) => { recovered.push(args); return true; };
  const rows = [listing("old", 90000), listing("other", 90000)];
  owner.track("old");
  assert.deepEqual(Object.keys(JSON.parse(marker)).sort(), ["instance", "key", "until"]);
  assert.deepEqual(await visitor.recover(rows, cancel), [rows[1]]);
  assert.equal(recovered.length, 0);
  owner.track();
  await new Promise(done => setImmediate(done));
  assert.deepEqual(await visitor.recover(rows, cancel), [rows[1]]);
  assert.deepEqual(recovered, [["first-tab", "old"]]);
  assert.equal(marker, null);
  owner.track("old");
  owner.track();
  mock.timers.tick(90001);
  assert.deepEqual(await visitor.recover(rows, cancel), rows);
  assert.equal(marker, null);
  assert.equal(recovered.length, 1);
  owner.track("private-ticket", true);
  await visitor.recover([], cancel);
  assert.equal(recovered.length, 1, "an active private queue cannot be cancelled by a sibling tab");
  owner.track();
  await new Promise(done => setImmediate(done));
  await owner.recover([], cancel);
  assert.equal(recovered.length, 1, "Next must not race a recovery in its own tab");
  await visitor.recover([], cancel);
  assert.deepEqual(recovered.at(-1),["first-tab","private-ticket"]);

  // Random pairing has no public ticket DELETE to wake the first guest.
  const privateEvents = [], privateRequests = [];
  const randomWaiting = {type:"waiting",entry:{key:"q",board:null,random:true}};
  const randomPair = {type:"matched",guest:false,entry:{...randomWaiting.entry,subject:"sonora-call:x"}};
  let randomReply = randomWaiting;
  const privateLobby = createCloudLobby({
    list: async () => [],
    async action(message) { privateRequests.push(message); return randomReply; },
  }, event => privateEvents.push(event), () => false);
  await privateLobby.send({type:"random",board:null});
  assert.equal(privateEvents.at(-1).type,"waiting");
  randomReply = randomPair;
  mock.timers.tick(2500);
  await new Promise(done => setImmediate(done));
  assert.equal(privateEvents.at(-1).type,"matched","receive a match while reading posts");
  randomReply = {...randomPair,guest:true,entry:{...randomPair.entry,key:"p2",subject:"sonora-call:y"}};
  await privateLobby.send({type:"next",key:"q",board:null});
  assert.equal(privateEvents.at(-1).entry.key,"p2");
  const beforeCancel = privateEvents.length;
  randomReply = new Promise(done => { resolve = done; });
  const switching = privateLobby.send({type:"next",key:"p2",board:null});
  await privateLobby.send({type:"cancel"});
  resolve(randomPair);
  await switching;
  mock.timers.tick(25000);
  await new Promise(done => setImmediate(done));
  assert.deepEqual(privateRequests.at(-1),{type:"cancel",key:"q"});
  assert.equal(privateEvents.length,beforeCancel,"cancel during Next must not restore a match");
  privateLobby.pause();
  const retryRequests = [];
  const retry = createCloudLobby({
    async action(message) {
      retryRequests.push(message);
      if (message.type === "next" || message.type === "cancel") return {type:"gone"};
      return {...randomPair,entry:{...randomPair.entry,language:"ja"}};
    },
  }, () => {}, () => false);
  await retry.send({type:"random",board:null,language:"ja"});
  await retry.send({type:"next",key:"q",board:null,language:"ja"});
  assert.deepEqual(retryRequests.at(-1),{type:"random",board:null,language:"ja"});
  await retry.send({type:"cancel"});
  retry.pause();

  const events = [];
  const host = createCloudLobby({
    list: async () => [],
    async action({type}) {
      if (type === "create") return waiting;
      throw Error("offline");
    },
  }, event => events.push(event.type), () => true);
  await host.send({type:"create"});
  mock.timers.tick(90001);
  await new Promise(done => setImmediate(done));
  assert.equal(events.at(-1), "gone", "an offline host must not keep waiting forever");
  host.pause();

  const snapshots = [];
  let source = [listing("expired", -5), listing("valid", 1200)];
  const observer = createCloudLobby({ list: async () => source }, event => {
    if (event.type === "offers") snapshots.push(event.entries.map(row => row.key).join(","));
  }, () => true);
  await observer.load();
  assert.equal(snapshots.at(-1), "valid");
  mock.timers.tick(1201);
  assert.equal(snapshots.at(-1), "", "expire without waiting for cleanup");
  source = [listing("renewed", 90000)];
  await observer.load();
  source = [listing("renewed", 150000)];
  for (let n = 0; n < 4; n++) {
    mock.timers.tick(25000);
    await new Promise(done => setImmediate(done));
  }
  assert.equal(snapshots.at(-1), "renewed");
  const old = source;
  source = new Promise(done => { resolve = done; });
  const load = observer.load();
  observer.changed({eventType: "DELETE", old: {key: "renewed"}});
  assert.equal(snapshots.at(-1), "", "remove synchronously, even during loading");
  source = old;
  resolve(old);
  await load;
  await new Promise(done => setImmediate(done));
  assert.equal(snapshots.at(-1), "", "ignore racing stale response");
  source = [listing("new-ticket", 5000)];
  await observer.load();
  observer.pause();
  mock.timers.tick(6000);
  await observer.load();
  assert.equal(snapshots.at(-1), "", "prune a stale tab on resume");
  observer.pause();
} finally {
  mock.timers.reset();
}
console.log("Verified abrupt tab exit, cross-tab isolation, expiry, renewal, deletion, resume and stale responses.");

const source = readFileSync(new URL("../src/cloud-live.mjs", import.meta.url), "utf8");
assert.ok(source.includes("private: true"));
assert.doesNotMatch(source, /\.upload\(|\.storage\b|\.insert\(|\.sendFrame\(/);
console.log("Verified guest reads, upload cleanup, clip size, invitation ownership and late match cancellation.");
