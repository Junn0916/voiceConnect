// All requests in this suite terminate on loopback or in a test double.
import assert from "node:assert/strict";
import { EventEmitter, once } from "node:events";
import { WebSocket } from "ws";
import { createCompanion, translateClip } from "../personal.mjs";
const origin = "http://127.0.0.1:49866";
const audio = Buffer.concat([Buffer.from("zh"), Buffer.alloc(48000, 4)]);
const completions = [];
class TranslationMock extends EventEmitter {
  constructor(url, options) {
    super();
    assert.equal(url, "wss://api.openai.com/v1/realtime/translations?model=gpt-realtime-translate");
    assert.equal(options.followRedirects, false);
    assert.equal(options.headers.Authorization, "Bearer test-only");
    this.readyState = WebSocket.OPEN;
    this.bufferedAmount = 0;
    this.chunks = [];
    queueMicrotask(() => this.emit("open"));
  }
  reply(event) {
    queueMicrotask(() => this.emit("message", Buffer.from(JSON.stringify(event))));
  }
  send(raw) {
    const packet = JSON.parse(raw);
    if (packet.type === "session.update") {
      assert.deepEqual(packet.session, { audio: { output: { language: "zh" } } });
      this.reply({ type: "session.updated" });
    } else if (packet.type === "session.input_audio_buffer.append") {
      this.chunks.push(Buffer.from(packet.audio, "base64"));
    } else if (packet.type === "session.close") {
      assert.equal(this.chunks.length, 5);
      assert.deepEqual(Buffer.concat(this.chunks), audio.subarray(2));
      completions.push("stub");
      for (const delta of ["测试", "译文"]) this.reply({ type: "session.output_transcript.delta", delta });
      this.reply({ type: "session.closed" });
    } else assert.fail("Unexpected event");
  }
  close() {
    this.readyState = WebSocket.CLOSED;
    this.emit("close");
  }
  terminate() {
    this.close();
  }
}
async function start(config) {
  const helper = createCompanion(config);
  helper.server.listen(0, "127.0.0.1");
  await once(helper.server, "listening");
  const url = "ws://127.0.0.1:" + helper.server.address().port + "/personal";
  async function open(from = origin) {
    const c = new WebSocket(url, { origin: from });
    await once(c, "open");
    return c;
  }
  return { ...helper, open };
}
function request(c, data, updates = []) {
  return new Promise((resolve, reject) => {
    function read(bytes) {
      assert.ok(!bytes.toString().includes("test-only"));
      const next = JSON.parse(bytes.toString());
      if (["deadline", "partial"].includes(next.type)) updates.push(next);
      else {
        c.off("message", read);
        c.off("close", fail);
        resolve(next);
      }
    }
    function fail() {
      reject(new Error("Closed before reply"));
    }
    c.once("close", fail);
    c.on("message", read);
    c.send(data);
  });
}
const timer = setTimeout(() => {
  throw Error("Personal API tests timed out");
}, 8000);
try {
  const demo = await start({ demo: true });
  try {
    await assert.rejects(demo.open("https://example.com"));
    assert.equal((await request(await demo.open(), "00000000:15")).type, "reject");
    assert.equal((await request(await demo.open(), demo.code + ":90")).type, "reject");
    const tab = await demo.open();
    const before = Date.now();
    const paired = await request(tab, demo.code + ":30");
    assert.equal(paired.type, "paired");
    assert.equal(paired.demo, true);
    assert.ok(paired.expiresAt >= before + 1800000 && paired.expiresAt <= Date.now() + 1800000);
    assert.ok(paired.idleAt >= before + 900000 && paired.idleAt <= Date.now() + 900000);
    await assert.rejects(demo.open());
    const progress = [];
    assert.deepEqual(await request(tab, audio, progress), { type: "preview" });
    assert.equal(progress[0].type, "deadline");
    assert.ok(progress[0].idleAt >= paired.idleAt);
    assert.deepEqual(completions, []);
    const done = once(demo.server, "close");
    tab.close();
    await done;
  } finally {
    demo.close();
  }
  let confirmed = false;
  const real = await start({
    key: "test-only",
    approve: async ({ seconds, target }) => {
      assert.equal(seconds, 1);
      assert.equal(target, "Simplified Chinese");
      return confirmed;
    },
    translate: (args) => translateClip(args, TranslationMock),
  });
  try {
    const tab = await real.open();
    const state = await request(tab, real.code + ":15");
    assert.equal(state.type, "paired");
    assert.equal(state.demo, false);
    assert.equal(state.idleAt, state.expiresAt);
    assert.equal((await request(tab, audio)).type, "cancelled");
    assert.deepEqual(completions, []);
    confirmed = true;
    const updates = [];
    assert.deepEqual(await request(tab, audio, updates), { type: "translated", text: "测试译文" });
    assert.deepEqual(updates.slice(1), [
      { type: "partial", text: "测试" },
      { type: "partial", text: "测试译文" },
    ]);
    assert.deepEqual(completions, ["stub"]);
    const closed = once(tab, "close");
    tab.send(Buffer.from("xx00"));
    await closed;
    assert.deepEqual(completions, ["stub"]);
  } finally {
    real.close();
  }
  const expires = await start({ demo: true, codeTTL: 35 });
  await once(expires.server, "close");
  const idle = await start({ demo: true, idleTTL: 65 });
  const c = await idle.open();
  await request(c, idle.code + ":60");
  await once(c, "close");
  const hard = await start({ demo: true, idleTTL: 1000, maxSessionMs: 235 });
  const h = await hard.open();
  const state = await request(h, hard.code + ":60");
  const ended = once(h, "close");
  for (let i = 0; i < 3; i++) {
    await new Promise((resolve) => setTimeout(resolve, 25));
    const renewed = [];
    await request(h, audio, renewed);
    assert.equal(renewed[0].idleAt, state.expiresAt);
  }
  await ended;
  assert.ok(Date.now() >= state.expiresAt - 2);
  const invalid = new AbortController();
  invalid.abort();
  await assert.rejects(
    translateClip(
      { key: "test-only", pcm: audio.subarray(2), language: "zh", signal: invalid.signal },
      TranslationMock,
    ),
  );
  assert.deepEqual(completions, ["stub"]);
  console.log(
    "Passed local pairing, exclusive tab, consent, idle and hard timeouts, and offline realtime protocol tests.",
  );
} finally {
  clearTimeout(timer);
}
