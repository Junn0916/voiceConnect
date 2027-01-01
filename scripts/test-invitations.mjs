import assert from "node:assert/strict";
import { once } from "node:events";
import { WebSocket } from "ws";
import { createVoiceServer } from "../serve.mjs";
const server = createVoiceServer();
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
const url = origin.replace("http:", "ws:");
const sockets = [];
const timer = setTimeout(() => {
  throw Error("Invitation test timed out");
}, 6500);
async function open(path = "/invites") {
  const ws = new WebSocket(url + path, { origin });
  sockets.push(ws);
  const messages = [];
  ws.on("message", (raw) => messages.push(JSON.parse(raw.toString())));
  async function expect(type) {
    if (!messages.length) await once(ws, "message");
    const value = messages.shift();
    if (type) assert.equal(value.type, type);
    return value;
  }
  await once(ws, "open");
  return {
    ws,
    expect,
    send: (obj) => ws.send(JSON.stringify(obj)),
    list: async () => (await expect("offers")).entries,
  };
}
try {
  const owner = await open(),
    visitor = await open(),
    observer = await open();
  for (const client of [owner, visitor, observer]) assert.deepEqual(await client.list(), []);
  // Private random waits never enter the topic list, even if another user
  // happens to know the ticket. Skip avoids the immediately preceding peer.
  owner.send({ type: "random", board: 1 });
  const privateTicket = (await owner.expect("waiting")).entry;
  assert.ok(privateTicket.random);
  visitor.send({ type: "join", key: privateTicket.key });
  await visitor.expect("gone");
  visitor.send({ type: "random", board: 8 });
  await visitor.expect("waiting");
  observer.send({ type: "random", board: 1 });
  const firstMatch = (await owner.expect("matched")).entry;
  assert.equal(firstMatch.subject, (await observer.expect("matched")).entry.subject);
  owner.send({ type: "next", key: firstMatch.key });
  await observer.expect("gone");
  const requeued = (await owner.expect("waiting")).entry;
  assert.equal(requeued.board, 1);
  observer.send({ type: "random", board: 1 });
  const requeuedPeer = (await observer.expect("waiting")).entry;
  const barrier = await open();
  assert.deepEqual(await barrier.list(), []);
  barrier.ws.close();
  visitor.send({ type: "cancel" });
  visitor.send({ type: "random", board: 1 });
  const nextMatch = (await visitor.expect("matched")).entry;
  assert.notEqual(nextMatch.key, privateTicket.key);
  assert.ok([requeued.key, requeuedPeer.key].includes(nextMatch.key));
  const partner = nextMatch.key === requeued.key ? owner : observer;
  assert.equal((await partner.expect("matched")).entry.subject, nextMatch.subject);
  visitor.send({ type: "cancel" });
  await partner.expect("gone");
  const bystander = partner === owner ? observer : owner;
  bystander.send({ type: "cancel" });
  bystander.send({ type: "random", board: 99 });
  await bystander.expect("invalid");
  owner.send({ type:"random", board:1, language:"ja-JP" });
  await owner.expect("invalid");
  owner.send({ type:"random", board:1, language:"ja" });
  const japanese = (await owner.expect("waiting")).entry;
  visitor.send({ type:"random", board:1, language:"ko" });
  await visitor.expect("waiting");
  observer.send({ type:"random", board:1, language:"ja" });
  assert.equal((await owner.expect("matched")).entry.language, "ja");
  assert.equal((await observer.expect("matched")).entry.key, japanese.key);
  observer.send({ type:"next", key:japanese.key, language:"ko" });
  assert.equal((await observer.expect("waiting")).entry.language,"ja");
  await owner.expect("gone");
  for (const client of [visitor, observer]) {
    client.send({ type:"cancel" });
    client.send({ type:"random", language:"unsupported" });
    await client.expect("invalid");
  }
  const title = "海街日记";
  const post = { type: "create", title, board: 1 };
  for (const bad of [
    { board: -1 },
    { board: 10 },
    { title: " " },
    { title: "a".repeat(49) },
    { sample: "b3-4" },
  ]) {
    owner.send({ ...post, ...bad });
    await owner.expect("invalid");
  }
  for (const [board, title, sample] of [
    [8, "三体", "b8-32"],
    [9, "葬送的芙莉莲", "b9-36"],
  ]) {
    owner.send({ type: "create", board, title, sample });
    const pending = (await owner.expect("waiting")).entry;
    assert.deepEqual(await owner.list(), []);
    assert.equal(pending.board, board);
    for (const peer of [observer, visitor]) assert.deepEqual(await peer.list(), [pending]);
    visitor.send({ type: "join", key: pending.key });
    const host = (await owner.expect("matched")).entry,
      guest = (await visitor.expect("matched")).entry;
    assert.equal(host.subject, guest.subject);
    assert.ok(host.subject.startsWith("b" + board + "-p"));
    for (const client of [owner, visitor, observer]) assert.deepEqual(await client.list(), []);
    const a = await open("/pair?subject=" + host.subject),
      b = await open("/pair?subject=" + guest.subject);
    assert.equal((await a.expect("pair")).first, true);
    assert.equal((await b.expect("pair")).first, false);
    a.ws.close();
    await b.expect("departed");
    visitor.send({ type: "cancel" });
    await owner.expect("gone");
  }
  owner.send(post);
  const pending = (await owner.expect("waiting")).entry;
  assert.equal(pending.title, title);
  assert.deepEqual(await owner.list(), []);
  assert.deepEqual(await observer.list(), [pending]);
  assert.deepEqual(await visitor.list(), [pending]);
  assert.equal(pending.subject, undefined);
  owner.send(post);
  await owner.expect("busy");
  const join = { type: "join", key: pending.key };
  visitor.send(join);
  const host = await owner.expect("matched"),
    guest = await visitor.expect("matched");
  assert.equal(host.guest, false);
  assert.equal(guest.guest, true);
  assert.equal(host.entry.subject, guest.entry.subject);
  assert.ok(!host.entry.subject.includes(pending.key));
  for (const client of [owner, visitor, observer]) assert.deepEqual(await client.list(), []);
  observer.send(join);
  await observer.expect("gone");
  const a = await open("/pair?subject=" + host.entry.subject),
    b = await open("/pair?subject=" + guest.entry.subject);
  assert.equal((await a.expect("pair")).first, true);
  assert.equal((await b.expect("pair")).first, false);
  b.ws.close();
  await a.expect("departed");
  visitor.send({ type: "cancel" });
  await owner.expect("gone");
  owner.send({ ...post, board: 0, title: "速通" });
  const next = (await owner.expect("waiting")).entry;
  assert.deepEqual(await owner.list(), []);
  for (const client of [visitor, observer]) assert.deepEqual(await client.list(), [next]);
  owner.send({ type: "cancel" });
  for (const client of [owner, visitor, observer]) assert.deepEqual(await client.list(), []);
  // Two guests act on the same still-visible card before either sees an update.
  owner.send(post);
  const race = (await owner.expect("waiting")).entry;
  for (const client of [owner, visitor, observer]) await client.list();
  for (const client of [visitor, observer]) client.send({ type: "join", key: race.key });
  const raceMatch = await owner.expect("matched");
  await owner.list();
  const responses = await Promise.all([visitor.expect(), observer.expect()]);
  assert.deepEqual(responses.map((m) => m.type).sort(), ["matched", "offers"]);
  const first = responses.findIndex((m) => m.type === "matched");
  assert.equal(responses[first].entry.subject, raceMatch.entry.subject);
  const winner = [visitor, observer][first];
  await winner.list();
  await [visitor, observer][1 - first].expect("gone");
  winner.send({ type: "cancel" });
  await owner.expect("gone");
  owner.send({ ...post, sample: "b1-0" });
  await owner.expect("waiting");
  for (const client of [owner, visitor, observer]) await client.list();
  visitor.send({ ...post, title: "Interstellar", sample: "b1-0" });
  assert.equal(
    (await owner.expect("matched")).entry.subject,
    (await visitor.expect("matched")).entry.subject,
  );
  for (const client of [owner, visitor, observer]) assert.deepEqual(await client.list(), []);
  owner.ws.close();
  await visitor.expect("gone");
  visitor.send(post);
  await visitor.expect("waiting");
  assert.equal((await observer.list()).length, 1);
  visitor.ws.close();
  assert.deepEqual(await observer.list(), []);
  console.log("Verified invite creation, single waiting state, private pair, cancellation and tab close.");
} finally {
  clearTimeout(timer);
  for (const socket of sockets) socket.terminate();
  server.close();
}
