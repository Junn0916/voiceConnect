import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
const source = (file) => readFileSync(new URL("../src/" + file, import.meta.url), "utf8");
const epoch = 1800000000000,
  hour = 3600000;
let now = epoch;
const fakeKey = "sk-proj-" + "example_".repeat(4);
const fields = new Map();
const storage = { getItem: (key) => fields.get(key), setItem: (key, value) => fields.set(key, value) };
let queue = Promise.resolve();
const locks = {
  request(name, f) {
    assert.ok(name.startsWith("voiceconnect.audio-day."));
    queue = queue.then(f, f);
    return queue;
  },
};
const runtime = { Date: { now: () => now }, setTimeout, clearTimeout, AbortController };
const { quotaTime, createUsageWindow, translationAllowance, translateRecording } = runInNewContext(
  source("day-allowance.js") +
    "\n" +
    source("direct-translation.js") +
    "\n({quotaTime,createUsageWindow,translationAllowance,translateRecording})",
  runtime,
);
const allowed = () => true,
  rejected = () => false;
const makeLedger = () => createUsageWindow({ storage, locks, now: () => now });
const mockGrant = () => ({ value: "ek_mock-only", expires: Math.floor((now + 2 * hour) / 1000) });
const capture = (hours) => translationAllowance(makeLedger(), hours, mockGrant(), allowed);
assert.equal(quotaTime(24 * hour), "24:00:00");
for (const hours of [1, 3, 6, 24]) {
  fields.clear();
  now = epoch;
  await assert.rejects(translationAllowance(makeLedger(), hours, null, allowed));
  const real = await capture(hours);
  assert.equal(real.maximum, hours * hour);
  assert.equal(real.until, epoch + 24 * hour);
  assert.equal(real.end, epoch + 2 * hour);
  assert.equal(await real.reserve(0), false);
  assert.equal(await real.reserve(90.01), false);
  assert.equal(await real.reserve(12.345), true);
  assert.equal(real.left, hours * hour - 12345);
  assert.equal(fields.size, 1);
  assert.equal(
    [...fields.values()].some((x) => x.includes("ek_") || x.includes("sk-")),
    false,
  );
  real.close();
  assert.equal(await real.reserve(1), false);
  now += 3 * hour;
  const renewed = await capture(hours);
  assert.equal(renewed.left, hours * hour - 12345);
  assert.equal(renewed.until, epoch + 24 * hour);
  await assert.rejects(capture(hours === 1 ? 3 : 1));
  now = epoch + 24 * hour - 100;
  const nearEnd = await capture(hours);
  assert.equal(nearEnd.end, epoch + 24 * hour);
  assert.equal(await nearEnd.reserve(1), false);
  now += 100;
  assert.equal(makeLedger().current(), null);
  assert.equal((await capture(3)).left, 3 * hour);
}
fields.clear();
now = epoch;
assert.equal(await makeLedger().begin(0, allowed), null);
assert.equal(await makeLedger().begin(6, rejected), null);
const pledgeSession = await capture(6);
const another = await capture(6);
const ledger = makeLedger();
await assert.rejects(
  pledgeSession.sponsor(3 * hour, () => {
    throw Error("unexpected");
  }),
  /limit/,
);
await assert.rejects(
  pledgeSession.sponsor(2 * hour, () => {
    throw Object.assign(Error("upstream"), { rejected: true });
  }),
  /upstream/,
);
assert.equal(ledger.current().left, 6 * hour);
const concurrent = await Promise.allSettled(
  [pledgeSession, another].map((s) =>
    s.sponsor(2 * hour, ({ token }) => assert.equal(token, mockGrant().value)),
  ),
);
assert.equal(concurrent.filter((t) => t.status === "fulfilled").length, 1);
assert.equal(ledger.current().left, 4 * hour);
assert.ok(!JSON.stringify([...fields]).includes("ek_"));
await assert.rejects(pledgeSession.sponsor(0, () => true), /limit/);
assert.equal(ledger.current().left, 4 * hour);
await ledger.release(pledgeSession.until, 2 * hour, hour);
assert.equal(ledger.current().left, 5 * hour);
await ledger.release(pledgeSession.until, 2 * hour, hour);
assert.equal(ledger.current().left, 5 * hour);
fields.clear();
const exact = await capture(1);
await exact.sponsor(hour, () => true);
const personalAtZero = await capture(1);
assert.equal(personalAtZero.left, 0);
assert.equal(await personalAtZero.reserve(1), false);
fields.clear();
const shorter = await capture(3);
now += 40 * 60 * 1000;
await shorter.sponsor(2 * hour, ({expires}) => assert.equal(expires - now, 80 * 60 * 1000));
now += 80 * 60 * 1000;
await ledger.release(shorter.until, 2 * hour, 600000);
assert.equal(ledger.current().left, 3 * hour - 600000);
await assert.rejects(shorter.sponsor(hour, () => true), /expired/);
assert.equal(ledger.current().left, 3 * hour - 600000);
fields.set(ledger.name, JSON.stringify([now, 6, 3 * hour, 3 * hour]));
assert.equal(ledger.current().left, 3 * hour, "old ledgers keep their usage");
fields.clear();
await assert.rejects(
  translationAllowance(makeLedger(), 1, { value: fakeKey, expires: epoch / 1000 + 60 }, allowed),
);
await assert.rejects(
  translationAllowance(makeLedger(), 1, { ...mockGrant(), expires: epoch / 1000 }, allowed),
);
assert.equal(fields.size, 0);
const first = await capture(1),
  second = await capture(1);
for (let i = 0; i < 39; i++) assert.ok(await first.reserve(90));
const result = await Promise.all([first.reserve(90), second.reserve(90)]);
assert.equal(result.filter(Boolean).length, 1);
assert.equal(makeLedger().current().left, 0);
await assert.rejects(capture(1));
fields.clear();
const expired = await capture(6);
now += 2 * hour;
assert.equal(await expired.reserve(1), false);
now = epoch;
// Run the isolated field with a fake message port and no access to a real network.
const frame = source("key-field.html").match(/<script nonce="__NONCE__">([\s\S]*?)<\/script>/)[1];
function isolated(exchanger) {
  const posted = [],
    listeners = {};
  const control = { disabled: true, setAttribute() {}, addEventListener: (id, cb) => (listeners[id] = cb) };
  const picker = { disabled: true, addEventListener: (id, cb) => (listeners[id] = cb) };
  const channel = { postMessage: (data) => posted.push(data), close() {} };
  const parent = {};
  runInNewContext(frame, {
    Date: runtime.Date,
    parent,
    AbortController,
    document: { documentElement: {}, querySelector: (q) => (q === "input[type=file]" ? picker : control) },
    window: { addEventListener: (id, f) => (listeners[id] = f) },
    fetch: exchanger,
    setTimeout,
    clearTimeout,
  });
  listeners.message({
    source: parent,
    ports: [channel],
    data: { label: "test", language: "zh", minutes: 120 },
  });
  return {
    posted,
    control,
    fill: (value) => {
      control.value = value;
      listeners.input();
    },
    importFile: async (name, text) => {
      picker.files = [{ name, size: text.length, text: async () => text }];
      await listeners.change();
      assert.equal(picker.value, "");
    },
    submit: () => channel.onmessage({ data: "authorize" }),
    close: () => channel.onmessage({ data: "dispose" }),
  };
}
const attempts = [];
const field = isolated(async (url, req) => {
  attempts.push([url, req]);
  return { ok: true, json: async () => ({ value: "ek_mock-only", expires_at: epoch / 1000 + 7000 }) };
});
field.fill("not-a-key");
assert.equal(field.posted.at(-1), "format");
for (const [name, text] of [
  ["a.txt", fakeKey + "\\n" + fakeKey],
  [".env", fakeKey],
  ["b.txt", "x".repeat(4097)],
  ["c.txt", "not a project key"],
  ["d.key", "sk-admin-" + "x".repeat(60)],
]) {
  await field.importFile(name, text);
  assert.equal(field.posted.at(-1), "invalidFile");
  assert.equal(field.control.value, "");
}
field.fill(fakeKey);
assert.equal(field.posted.at(-1), "ready");
await field.importFile("private.key", "\n" + fakeKey + "\n");
assert.equal(field.control.value, fakeKey);
assert.equal(field.posted.at(-1), "ready");
assert.equal(attempts.length, 0);
await field.submit();
assert.equal(attempts.length, 1);
const [url, req] = attempts[0];
assert.equal(url, "https://api.openai.com/v1/realtime/translations/client_secrets");
assert.equal(req.credentials, "omit");
assert.equal(req.redirect, "error");
assert.equal(req.headers.Authorization, "Bearer " + fakeKey);
assert.equal(JSON.parse(req.body).expires_after.seconds, 7200);
assert.equal(JSON.parse(req.body).session.model, "gpt-realtime-translate");
assert.equal(field.control.value, "");
assert.equal(field.posted.at(-1).value, "ek_mock-only");
assert.ok(!JSON.stringify(field.posted).includes(fakeKey));
await field.close();
const invalid = isolated(async () => ({
  ok: true,
  json: async () => ({ value: fakeKey, expires_at: epoch / 1000 + 10 }),
}));
invalid.fill(fakeKey);
await invalid.submit();
assert.equal(invalid.posted.at(-1), "failed");
assert.equal(invalid.control.value, "");
assert.ok(!JSON.stringify(invalid.posted).includes(fakeKey));
await invalid.close();
const temp = isolated(() => assert.fail("Existing translation grant must not call the exchange endpoint"));
temp.fill("ek_mock-only");
await temp.submit();
assert.equal(temp.posted.at(-1).value, "ek_mock-only");
await temp.close();
// Test translating a prerecorded clip using mock WebRTC / AudioContext only.
let stopped = 0,
  closed = 0,
  requests = 0;
const track = {
  stop() {
    stopped++;
  },
};
runtime.window = {
  AudioContext: class {
    async resume() {}
    async close() {}
    createMediaStreamDestination() {
      return { stream: { getAudioTracks: () => [track], getTracks: () => [track] } };
    }
    createBufferSource() {
      return {
        start() {
          queueMicrotask(() => this.onended?.());
        },
        stop() {},
        connect() {},
        disconnect() {},
      };
    }
  },
};
runtime.RTCPeerConnection = class {
  addTrack(actual) {
    assert.equal(actual, track);
  }
  async createOffer() {
    return { sdp: "test-sdp" };
  }
  async setLocalDescription() {}
  async setRemoteDescription({ sdp }) {
    assert.equal(sdp, "answer");
    this.channel.onopen();
  }
  close() {
    closed++;
  }
  createDataChannel(label) {
    assert.equal(label, "oai-events");
    const reply = (type, delta) =>
      queueMicrotask(() => this.channel.onmessage({ data: JSON.stringify({ type, delta }) }));
    this.channel = {
      send(data) {
        const event = JSON.parse(data);
        if (event.type === "session.update") {
          assert.equal(event.session.audio.output.language, "zh");
          reply("session.updated");
          reply("session.output_transcript.delta", "离线");
        } else {
          assert.equal(event.type, "session.close");
          reply("session.output_transcript.delta", "测试");
          reply("session.closed");
        }
      },
      close() {},
    };
    return this.channel;
  }
};
runtime.fetch = async (url, req) => {
  requests++;
  assert.equal(url, "https://api.openai.com/v1/realtime/translations/calls");
  assert.equal(req.headers.Authorization, "Bearer ek_mock-only");
  assert.equal(req.body, "test-sdp");
  assert.equal(req.redirect, "error");
  assert.equal(req.credentials, "omit");
  return { ok: true, text: async () => "answer" };
};
const signal = new AbortController().signal;
const deltas = [];
await assert.rejects(translateRecording({ duration: 1 }, "zh", fakeKey, signal, () => {}));
assert.equal(requests, 0);
assert.equal(
  await translateRecording({ duration: 1 }, "zh", "ek_mock-only", signal, (t) => deltas.push(t)),
  "离线测试",
);
assert.deepEqual(deltas, ["离线", "离线测试"]);
assert.deepEqual([stopped, closed, requests], [1, 1, 1]);
console.log(
  "Passed 24-hour windows, reauthorization, cross-tab reservations, token isolation and offline WebRTC.",
);
