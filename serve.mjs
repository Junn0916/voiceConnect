// Local-only pairing. A connection has at most one peer. Neither path persists audio.
import { createInvitations } from "./invitations.mjs";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { WebSocketServer, WebSocket } from "ws";

const sections = JSON.parse(readFileSync(new URL("./src/sections.json", import.meta.url), "utf8"));
const sampleRoom = new RegExp("^b(?:" + sections.map((_, id) => id).join("|") + ")-[0-9]{1,4}$");
export function createVoiceServer(indexFile = new URL("./index.html", import.meta.url)) {
  const configured = Number(process.env.VC_SHARED_REMAINING ?? 200);
  const balance = Number.isFinite(configured) && configured >= 0 && configured <= 200 ? configured : 200;
  const queue = new Map();
  const sockets = new WebSocketServer({ noServer: true, perMessageDeflate: false, maxPayload: 65536 });
  const allowed = (req) =>
    /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host || "") &&
    (!req.headers.origin || req.headers.origin === "http://" + req.headers.host);
  const server = createServer((req, res) => {
    if (!allowed(req)) {
      res.writeHead(403).end();
      return;
    }
    const url = new URL(req.url, "http://" + req.headers.host);
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
      const doc = readFileSync(indexFile, "utf8").replace(
        "<html lang=",
        '<html data-local-pairs="true" data-shared-credit="' + balance + '" lang=',
      );
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(doc);
      return;
    }
    res.writeHead(404).end();
  });
  server.on("upgrade", (req, socket, head) => {
    if (!allowed(req) || !req.headers.origin || sockets.clients.size >= 64) return socket.destroy();
    const url = new URL(req.url, "http://" + req.headers.host);
    if (url.pathname === "/invites") return sockets.handleUpgrade(req, socket, head, invitations.accept);
    const subject = url.searchParams.get("subject");
    if (url.pathname !== "/pair" || (!sampleRoom.test(subject) && !invitations.has(subject)))
      return socket.destroy();
    sockets.handleUpgrade(req, socket, head, (s) => accept(s, subject));
  });
  const send = (c, message) => {
    if (c?.readyState === WebSocket.OPEN) c.send(JSON.stringify(message));
  };
  const invitations = createInvitations(send, sections.length);
  function choose(pair, mode) {
    if (pair.mode) return;
    pair.mode = mode;
    clearTimeout(pair.deadline);
    for (const caller of pair.ends) send(caller, { type: "route", mode });
  }
  function accept(client, subject) {
    client.on("error", () => client.terminate());
    client.on("close", () => {
      if (queue.get(subject) === client) queue.delete(subject);
      const pair = client.pair;
      if (!pair) return;
      clearTimeout(pair.deadline);
      const peer = client.peer;
      client.peer = client.pair = null;
      peer.peer = peer.pair = null;
      send(peer, { type: "departed" });
      peer.close();
    });
    client.on("message", (data, binary) => {
      const peer = client.peer,
        pair = client.pair;
      if (!pair || peer.readyState !== WebSocket.OPEN) return;
      if (binary) {
        if (
          pair.mode === "loopback" &&
          data.length >= 320 &&
          data.length <= 7680 &&
          data.length % 2 === 0 &&
          peer.bufferedAmount < 65536
        )
          peer.send(data, { binary: true });
        return;
      }
      if (pair.mode) return;
      try {
        const { type, description, ice } = JSON.parse(data.toString());
        if (type === "ready") {
          pair.ready.add(client);
          if (pair.ready.size === 2) choose(pair, "direct");
        } else if (type === "fallback") choose(pair, "loopback");
        else if (type === "signal" && (description || ice)) send(peer, { type, description, ice });
      } catch {
        client.close(1007);
      }
    });
    const waiting = queue.get(subject);
    if (!waiting || waiting.readyState !== WebSocket.OPEN) {
      queue.set(subject, client);
      return;
    }
    queue.delete(subject);
    const pair = { ends: [waiting, client], ready: new Set(), mode: null };
    waiting.peer = client;
    client.peer = waiting;
    waiting.pair = client.pair = pair;
    // Decide once, before playback starts, so an ICE timeout never interrupts speech.
    pair.deadline = setTimeout(() => choose(pair, "loopback"), 1250);
    send(waiting, { type: "pair", first: true });
    send(client, { type: "pair", first: false });
  }
  return server;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const server = createVoiceServer();
  server.listen(Number(process.argv[2] || 49866), "127.0.0.1", () =>
    console.log("Voice Connect http://127.0.0.1:" + server.address().port + "/"),
  );
}
