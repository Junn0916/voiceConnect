// Browser fixture for a real two-peer loopback. Both senders use a generated signal, never a microphone.
import { createVoiceServer } from "../serve.mjs";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const read = (name) => readFileSync(new URL("../src/" + name + ".js", import.meta.url), "utf8");
const scratch = mkdtempSync(join(tmpdir(), "vc-rtc-"));
const doc = join(scratch, "index.html");
const test = async function () {
  const button = document.querySelector("button"),
    status = document.querySelector("pre");
  const show = (label) => {
    status.textContent += label + "\n";
  };
  button.disabled = true;
  status.textContent = "";
  const ctx = new AudioContext({ latencyHint: "interactive" });
  await ctx.resume();
  const uri = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
  const worklet = ctx.audioWorklet.addModule(uri);
  const sessions = [],
    tracks = [],
    r = [],
    calls = [];
  let started = false,
    finished = false;
  function ping(dest, start, length, f) {
    const osc = ctx.createOscillator(),
      envelope = ctx.createGain();
    osc.frequency.value = f;
    envelope.gain.value = 0.12;
    osc.connect(envelope).connect(dest);
    osc.start(start);
    osc.stop(start + length);
  }
  function run() {
    if (started || !sessions.every((s) => s.state === "connected") || sessions.length < 2) return;
    started = true;
    show("Audio path: " + sessions[0].route);
    const t = ctx.currentTime + 0.36;
    for (const [sender, delay, length] of [
      [0, 0, 0.85],
      [1, 0.52, 0.86],
      [0, 1.15, 0.94],
      [1, 1.72, 0.9],
    ]) {
      ping(tracks[sender], t + delay, length, sender ? 544 : 364);
    }
    setTimeout(() => {
      if (finished) return;
      sessions[0].muteMic(true);
      ping(tracks[0], ctx.currentTime + 0.15, 0.4, 370);
    }, 3650);
    setTimeout(() => {
      finished = true;
      const order = r.map((rows) => rows.map((row) => row.who).join(""));
      for (const rows of r)
        show(rows.map((a) => a.who + " " + a.start.toFixed(0) + "–" + a.last.toFixed(0)).join(" / "));
      const overlap = r.every((rows) => rows.slice(1).every((b, i) => b.start < rows[i].last));
      const ok =
        overlap && order.every((s) => s === "ABAB") && r.every((rows) => rows.every((row) => row.done));
      show(
        (ok ? "PASS" : "FAIL") +
          " | " +
          order.join(" / ") +
          " | simultaneous audio " +
          overlap +
          " | mic mute " +
          order.every((s) => s.length === 4),
      );
      sessions.forEach((s) => s.close());
      ctx.close();
      button.disabled = false;
    }, 5200);
  }
  for (let k = 0; k < 2; k++) {
    const out = ctx.createMediaStreamDestination();
    tracks[k] = out;
    r[k] = [];
    const session = createDuplex({
      ctx,
      earMuted: true,
      micMuted: false,
      subject: "b1-0",
      openInput: async () => out.stream,
      worklet: () => worklet,
      notify(v) {
        show((k ? "B" : "A") + " " + v);
        if (v === "connected") run();
      },
      onMessage(owner, at) {
        const row = { who: (owner === "mine") === (k === 0) ? "A" : "B", start: at, last: at };
        r[k].push(row);
        return row;
      },
      updateMessage(row, _, rms) {
        if (rms > 0.009) row.last = ctx.currentTime * 1000;
      },
      finishMessage(row) {
        row.done = true;
      },
    });
    sessions.push(session);
  }
  for (const s of sessions) await s.start();
  await worklet;
  URL.revokeObjectURL(uri);
  setTimeout(() => {
    if (!started) {
      show("FAIL | peers could not connect");
      sessions.forEach((s) => s.close());
      ctx.close();
      button.disabled = false;
    }
  }, 12000);
};
writeFileSync(
  doc,
  '<!doctype html><html lang="en"><meta charset="utf-8"><title>Voice Connect · Audio test</title><h1>Local duplex check</h1><button>Test two synthetic tracks</button><pre>No microphone access</pre><script>' +
    ["turns", "voice-session", "rtc"].map(read).join("\n") +
    "\nconst code=" +
    JSON.stringify(read("capture-worklet")) +
    ';document.querySelector("button").onclick=' +
    test.toString() +
    ";</script></html>",
);
const server = createVoiceServer(doc);
server.listen(0, "127.0.0.1", () => console.log("http://127.0.0.1:" + server.address().port + "/"));
process.on("exit", () => rmSync(scratch, { recursive: true, force: true }));
process.on("SIGINT", () => process.exit(0));
