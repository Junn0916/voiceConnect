// Browser fixture for a real two-peer loopback. Both senders use a generated signal, never a microphone.
import { createVoiceServer } from "../serve.mjs";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const read = (name) => readFileSync(new URL("../src/" + name + ".js", import.meta.url), "utf8");
const scratch = mkdtempSync(join(tmpdir(), "vc-rtc-"));
const doc = join(scratch, "index.html");
const cloud = process.argv.includes("--cloud");
const dependencies = cloud
  ? readFileSync(new URL("../node_modules/@supabase/supabase-js/dist/umd/supabase.js", import.meta.url), "utf8") +
    "\n" + ["forum", "cloud-live"].map((file) =>
      readFileSync(new URL("../src/" + file + ".mjs", import.meta.url), "utf8").replace(/^export /gm, "")
    ).join("\n") + "\nconst config=" + readFileSync(new URL("../src/supabase.json", import.meta.url), "utf8") + ";"
  : "const config=null;";

async function makePair(show) {
  if (!config) return { subject: "b1-0", close() {} };
  const clients = [0, 1].map((id) => supabase.createClient(config.url, config.publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "sonora-test-" + id },
  }));
  const api = clients.map((c) => liveApi(c, createForum(c).identify));
  let key;
  async function close() {
    if (key) await api[0].action({ type: "cancel", key }).catch(() => {});
    await Promise.all(clients.map((c) => c.auth.signOut()));
    show("Test sessions closed");
  }
  try {
    const testId = crypto.randomUUID();
    const title = "QA · " + testId.slice(0, 8);
    show("Temporary invitation " + title);
    for (const client of clients) {
      const auth = await client.auth.signInAnonymously({ options: { data: { sonora_audio_test: testId } } });
      if (auth.error) throw auth.error;
    }
    const waiting = await api[0].action({ type: "create", board: 1, title });
    key = waiting.entry.key;
    const joined = await api[1].action({ type: "join", key });
    const host = await api[0].action({ type: "pulse", key });
    if (!joined.guest || !host.entry.subject || joined.entry.subject !== host.entry.subject)
      throw Error("Matching failed");
    show("Supabase matched two anonymous users");
    const firstLease = [true, true];
    return {
      subject: host.entry.subject,
      async relay(k) {
        const lease = await api[k].relay(host.entry);
        // Advance the first renewal locally without modifying Cloudflare's TTL.
        if (renewTest && firstLease[k]) lease.expires = Date.now() + 145000;
        firstLease[k] = false;
        return lease;
      },
      connect: (k, options) => connectCloudPair(clients[k], k === 0, options),
      close,
    };
  } catch (error) {
    await close();
    throw error;
  }
}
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
  let pair;
  try {
    pair = await makePair(show);
  } catch {
    show("FAIL | Supabase setup");
    await ctx.close();
    button.disabled = false;
    return;
  }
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
  async function run() {
    if (started || !sessions.every((s) => s.state === "connected") || sessions.length < 2) return;
    started = true;
    show("Audio path: " + sessions[0].route);
    if (renewTest) {
      show("Waiting for credential renewal");
      const until = Date.now() + 52000;
      while (!sessions.every((s) => s.renewalCount > 0) && Date.now() < until)
        await new Promise((resolve) => setTimeout(resolve, 250));
      if (!sessions.every((s) => s.renewalCount > 0)) {
        show("FAIL | renewal timed out");
        sessions.forEach((s) => s.close());
        await pair.close();
        await ctx.close();
        button.disabled = false;
        return;
      }
      show("Both peers renewed their own TURN credentials");
      await new Promise((resolve) => setTimeout(resolve, 2200));
    }
    const t = ctx.currentTime + 0.36;
    // Keep the original fast-interruption test. The longer case leaves 600 ms
    // of overlap per handoff, so we can measure relay delay independently.
    const sustained = config && !briefTest;
    const scenario = sustained ? [
      [0, 0, 1.5],
      [1, 0.9, 1.5],
      [0, 1.8, 1.5],
      [1, 2.7, 1.5],
    ] : [
      [0, 0, 0.85],
      [1, 0.52, 0.86],
      [0, 1.15, 0.94],
      [1, 1.72, 0.9],
    ];
    for (const [sender, delay, length] of scenario) {
      ping(tracks[sender], t + delay, length, sender ? 544 : 364);
    }
    setTimeout(() => {
      if (finished) return;
      sessions[0].muteMic(true);
      ping(tracks[0], ctx.currentTime + 0.15, 0.4, 370);
    }, sustained ? 5500 : 3650);
    setTimeout(async () => {
      finished = true;
      const routes = config ? await Promise.all(sessions.map((s) => s.routeTypes())) : [];
      const privateRoute = !config || (routes.length === 2 && routes.every(
        (types) => types?.length === 2 && types.every((type) => type === "relay")));
      if (config) show("Selected ICE candidate types " + JSON.stringify(routes));
      const order = r.map((rows) => rows.map((row) => row.who).join(""));
      if (order.every((s) => s === "ABAB")) {
        const latency = scenario.map(([sender], i) =>
          Math.round(r[1 - sender][i].start - r[sender][i].start));
        show("Remote minus local onset (ms) " + latency.join(", "));
      }
      for (const rows of r)
        show(rows.map((a) => a.who + " " + a.start.toFixed(0) + "–" + a.last.toFixed(0)).join(" / "));
      const overlap = r.every((rows) => rows.slice(1).every((b, i) => b.start < rows[i].last));
      const ok =
        privateRoute && overlap && order.every((s) => s === "ABAB") && r.every((rows) => rows.every((row) => row.done));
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
      pair.close();
      ctx.close();
      button.disabled = false;
    }, sustained ? 7200 : 5200);
  }
  for (let k = 0; k < 2; k++) {
    const out = ctx.createMediaStreamDestination();
    tracks[k] = out;
    r[k] = [];
    const session = createDuplex({
      ctx,
      earMuted: true,
      micMuted: false,
      subject: pair.subject,
      prepareRelay: pair.relay ? () => pair.relay(k) : undefined,
      connect: pair.connect ? (options) => pair.connect(k, options) : connectLocalPair,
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
      pair.close();
      ctx.close();
      button.disabled = false;
    }
  }, config ? 65000 : 12000);
};
writeFileSync(
  doc,
  '<!doctype html><html lang="en"><meta charset="utf-8"><title>Sonora · Audio test</title><h1>' +
    (cloud ? "Supabase and WebRTC" : "Local duplex check") +
    '</h1><button>Test two synthetic tracks</button><pre>No microphone access</pre><script>' +
    dependencies + "\nconst renewTest=" + (cloud && process.argv.includes("--renew")) + ";\n" +
    "const briefTest=" + process.argv.includes("--brief") + ";\n" +
    makePair.toString() + "\n" +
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
