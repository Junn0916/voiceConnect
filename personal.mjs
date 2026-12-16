// Optional, user-run companion. The standard key exists only in this process.
// The tab can request a single clip translation, never a general HTTP request.
import { createServer } from "node:http";
import { randomInt, randomUUID } from "node:crypto";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { fileURLToPath } from "node:url";
import { WebSocketServer, WebSocket } from "ws";

const languages = new Map(
  Object.entries({
    zh: "Simplified Chinese",
    en: "English",
    ja: "Japanese",
    ko: "Korean",
    es: "Spanish",
    pt: "Portuguese",
    fr: "French",
    de: "German",
    it: "Italian",
    ru: "Russian",
    hi: "Hindi",
    id: "Indonesian",
    vi: "Vietnamese",
  }),
);
const bytesPerSecond = 48000;
const translationURL = "wss://api.openai.com/v1/realtime/translations?model=gpt-realtime-translate";
// One user-approved clip per session. The ordinary API key never reaches the site.
// Accept only transcript events and wait for the provider to finish flushing.
export function translateClip({ key, pcm, language, signal, onDelta = () => {} }, Socket = WebSocket) {
  if (
    !languages.has(language) ||
    signal.aborted ||
    !pcm.length ||
    pcm.length % 2 ||
    pcm.length > 90 * bytesPerSecond
  )
    return Promise.reject(new Error("invalid clip"));
  return new Promise((resolve, reject) => {
    const ws = new Socket(translationURL, {
      headers: { Authorization: "Bearer " + key, "OpenAI-Safety-Identifier": randomUUID() },
      followRedirects: false,
      perMessageDeflate: false,
      handshakeTimeout: 10000,
      maxPayload: 2 ** 20,
    });
    let closing = false,
      done = false,
      text = "",
      offset = 0,
      next;
    const finish = (ok) => {
      if (done) return;
      done = true;
      clearTimeout(next);
      signal.removeEventListener("abort", cancel);
      if (ok && text.trim()) {
        resolve(text.trim());
        ws.close();
      } else {
        reject(new Error("translation interrupted"));
        ws.terminate();
      }
    };
    const cancel = () => finish(false);
    signal.addEventListener("abort", cancel, { once: true });
    function send(event) {
      if (signal.aborted || ws.readyState !== WebSocket.OPEN) return cancel();
      ws.send(JSON.stringify(event));
    }
    function pump() {
      if (done || closing) return;
      if (signal.aborted) return cancel();
      if (ws.bufferedAmount > 262144) {
        next = setTimeout(pump, 10);
        return;
      }
      if (offset === pcm.length) {
        closing = true;
        send({ type: "session.close" });
        return;
      }
      const end = Math.min(offset + 9600, pcm.length);
      send({
        type: "session.input_audio_buffer.append",
        audio: pcm.subarray(offset, end).toString("base64"),
      });
      offset = end;
      next = setTimeout(pump, 20);
    }
    ws.on("error", cancel);
    ws.on("close", cancel);
    ws.on("open", () => send({ type: "session.update", session: { audio: { output: { language } } } }));
    ws.on("message", (raw) => {
      if (done) return;
      try {
        const event = JSON.parse(raw.toString());
        if (event.type === "session.updated" && !offset) pump();
        if (event.type === "session.output_transcript.delta" && typeof event.delta === "string") {
          text += event.delta;
          if (text.length > 12000) return cancel();
          onDelta(text);
        }
        if (event.type === "session.closed") finish(closing);
        if (event.type === "error" || event.type === "session.error") cancel();
      } catch {
        cancel();
      }
    });
  });
}

export function createCompanion({
  key,
  demo = false,
  sitePort = 49866,
  approve = async () => false,
  translate = translateClip,
  codeTTL = 120000,
  idleTTL = 900000,
  maxSessionMs = 3600000,
  onEnd = () => {},
} = {}) {
  if (!demo && !key) throw Error("Key required");
  const server = createServer((req, res) => res.writeHead(404).end());
  const ws = new WebSocketServer({
    noServer: true,
    perMessageDeflate: false,
    maxPayload: bytesPerSecond * 90 + 2,
  });
  const origins = new Set(["http://127.0.0.1:" + sitePort, "http://localhost:" + sitePort]);
  const code = randomInt(10000000, 100000000).toString();
  let owner = null,
    failures = 0,
    closed = false,
    pending = null;
  let expiresAt = Date.now() + codeTTL;
  let idleAt = expiresAt;
  let timer = setTimeout(close, codeTTL);
  const expired = () => Date.now() >= Math.min(expiresAt, idleAt);
  function close() {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    pending?.abort();
    key = null;
    for (const c of ws.clients) c.terminate();
    ws.close();
    server.close();
    onEnd();
  }
  // The hard deadline is fixed at pairing. Activity only renews the idle timer.
  function renew() {
    idleAt = Math.min(expiresAt, Date.now() + idleTTL);
    clearTimeout(timer);
    timer = setTimeout(close, Math.max(0, idleAt - Date.now()));
  }
  server.on("upgrade", (req, stream, head) => {
    if (
      closed ||
      owner ||
      req.url !== "/personal" ||
      !origins.has(req.headers.origin) ||
      req.headers.host !== "127.0.0.1:" + server.address().port ||
      ws.clients.size >= 5
    )
      return stream.destroy();
    ws.handleUpgrade(req, stream, head, (c) => {
      const deadline = setTimeout(() => c.terminate(), 6000);
      const send = (type, extra = {}) => {
        if (c.readyState === WebSocket.OPEN) c.send(JSON.stringify({ type, ...extra }));
      };
      c.on("error", () => c.terminate());
      c.on("close", () => {
        clearTimeout(deadline);
        if (owner === c) close();
      });
      c.on("message", async (bytes, binary) => {
        if (closed) return;
        if (expired()) return close();
        if (!owner) {
          const match = !binary && bytes.length === 11 && /^(\d{8}):(15|30|60)$/.exec(bytes.toString());
          if (!match || match[1] !== code) {
            send("reject");
            c.close();
            if (++failures >= 5) close();
            return;
          }
          clearTimeout(deadline);
          owner = c;
          expiresAt = Date.now() + Math.min(Number(match[2]) * 60000, maxSessionMs);
          for (const other of ws.clients) if (other !== c) other.terminate();
          renew();
          send("paired", { demo, expiresAt, idleAt });
          return;
        }
        if (owner !== c) return c.terminate();
        if (!binary || pending || bytes.length < 4 || bytes.length % 2 !== 0) return c.close(1008);
        const language = bytes.subarray(0, 2).toString("utf8");
        if (!languages.has(language)) return c.close(1008);
        renew();
        send("deadline", { idleAt });
        if (demo) {
          send("preview");
          return;
        }
        const pcm = bytes.subarray(2);
        const controller = new AbortController();
        pending = controller;
        const timeout = setTimeout(() => controller.abort(), 90000);
        try {
          const allowed = await approve({
            seconds: Math.ceil(pcm.length / bytesPerSecond),
            target: languages.get(language),
            signal: controller.signal,
          });
          if (expired()) return close();
          if (!allowed || closed || controller.signal.aborted || c.readyState !== WebSocket.OPEN)
            return send("cancelled");
          const text = await translate({
            key,
            pcm,
            language,
            signal: controller.signal,
            onDelta: (partial) => {
              if (!closed && !controller.signal.aborted && !expired()) send("partial", { text: partial });
            },
          });
          if (expired()) return close();
          if (!closed && !controller.signal.aborted) send("translated", { text });
          else send("cancelled");
        } catch {
          send(controller.signal.aborted ? "cancelled" : "error");
        } finally {
          clearTimeout(timeout);
          pcm.fill(0);
          pending = null;
        }
      });
    });
  });
  return { server, close, code };
}

async function start() {
  const demo = process.argv.includes("--demo");
  let key;
  if (!demo) {
    if (!process.stdin.isTTY) throw Error("interactive terminal required");
    // Ask only in this terminal, never in a remote website, URL or shell argument.
    const silent = new Writable({
      write(_data, _encoding, done) {
        done();
      },
    });
    const input = createInterface({ input: process.stdin, output: silent, terminal: true, historySize: 0 });
    input.once("SIGINT", () => input.close());
    console.log(
      "Use a dedicated expiring project key. Set a monthly hard limit where available. Alerts alone do not stop charges. https://platform.openai.com/api-keys",
    );
    process.stdout.write(
      "OpenAI API key for gpt-realtime-translate (hidden, local memory only, no call on pairing): ",
    );
    try {
      key = (await input.question("")).trim();
    } finally {
      input.close();
      console.log("");
    }
    if (!/^sk-[A-Za-z0-9_-]{20,300}$/.test(key)) {
      console.error("No valid key format. Use npm run personal:demo to try offline.");
      process.exitCode = 1;
      return;
    }
  }
  async function approve({ seconds, target, signal }) {
    const ask = createInterface({ input: process.stdin, output: process.stdout, historySize: 0 });
    ask.once("SIGINT", () => ask.close());
    try {
      const answer = await ask.question(
        "Send " +
          seconds +
          "s of your recording to OpenAI for " +
          target +
          " captions? Your personal API account will be charged. [y/N] ",
        { signal },
      );
      return answer.trim().toLowerCase() === "y";
    } finally {
      ask.close();
    }
  }
  const client = createCompanion({
    key,
    demo,
    approve,
    onEnd: () => {
      console.log("Disconnected.");
      process.stdin.pause();
    },
  });
  key = null;
  client.server.on("error", () => {
    console.error("Local pairing port unavailable.");
    client.close();
    process.exitCode = 1;
  });
  client.server.listen(49867, "127.0.0.1", () => {
    console.log((demo ? "Offline demo" : "Voice Connect") + " · Pairing code (2 min): " + client.code);
    console.log("Keep this terminal open. Ctrl+C disconnects.");
  });
  process.once("SIGINT", client.close);
  process.once("SIGTERM", client.close);
}
if (process.argv[1] === fileURLToPath(import.meta.url))
  start().catch(() => {
    console.error("Use a local terminal to connect.");
    process.exitCode = 1;
  });
