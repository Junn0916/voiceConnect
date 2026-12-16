import assert from "node:assert/strict";
import { once } from "node:events";
import WebSocket from "ws";
import { createVoiceServer } from "../serve.mjs";
const server = createVoiceServer();
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
const sockets = [];
const timer = setTimeout(() => {
  throw Error("Pair test timeout");
}, 5500);
const open = async (id) => {
  const ws = new WebSocket(origin.replace("http", "ws") + "/pair?subject=" + id, { origin });
  sockets.push(ws);
  const msgs = [];
  ws.on("message", (bytes, binary) => msgs.push(binary ? bytes : JSON.parse(bytes.toString())));
  const next = async () => {
    if (!msgs.length) await once(ws, "message");
    return msgs.shift();
  };
  await once(ws, "open");
  return { ws, msgs, next };
};
try {
  const a = await open("b1-0"),
    unrelated = await open("b1-3"),
    b = await open("b1-0");
  assert.equal((await a.next()).first, true);
  assert.equal((await b.next()).first, false);
  const extra = await open("b1-0");
  assert.equal(extra.msgs.length, 0);
  a.ws.send(JSON.stringify({ type: "fallback" }));
  assert.equal((await b.next()).mode, "loopback");
  assert.equal((await a.next()).mode, "loopback");
  const wave = Buffer.alloc(1920, 2);
  a.ws.send(wave);
  assert.deepEqual(await b.next(), wave);
  assert.equal(unrelated.msgs.length, 0);
  assert.equal(extra.msgs.length, 0);
  b.ws.close();
  assert.equal((await a.next()).type, "departed");
  const fourth = await open("b1-0");
  assert.equal((await extra.next()).first, true);
  assert.equal((await fourth.next()).first, false);
  extra.ws.send(JSON.stringify({ type: "ready" }));
  fourth.ws.send(JSON.stringify({ type: "ready" }));
  assert.equal((await extra.next()).mode, "direct");
  assert.equal((await fourth.next()).mode, "direct");
  assert.equal(unrelated.msgs.length, 0);
  console.log("Pair isolation, disconnection, route selection and one-to-one forwarding passed.");
} finally {
  clearTimeout(timer);
  for (const s of sockets) s.terminate();
  server.close();
}
