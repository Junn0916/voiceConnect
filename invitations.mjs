// A public invitation and a private call have different keys. Only the matched
// pair receive the call key. Leaving the page removes the invitation.
import { randomUUID } from "node:crypto";
import { WebSocket } from "ws";

export function createInvitations(send, boardCount) {
  const clients = new Set(),
    pending = new Map(),
    rooms = new Set();
  function list(client) {
    const entries = [];
    for (const owner of pending.values()) if (owner !== client) entries.unshift(owner.offer);
    send(client, { type: "offers", entries });
  }
  function broadcast() {
    for (const socket of clients) list(socket);
  }
  function clear(client) {
    if (client.offer) {
      pending.delete(client.offer.key);
      client.offer = null;
      broadcast();
    }
    if (client.partner) {
      const peer = client.partner;
      rooms.delete(client.room);
      client.partner = peer.partner = client.room = peer.room = null;
      send(peer, { type: "gone" });
    }
  }
  function match(client, owner) {
    if (!owner || owner === client || owner.readyState !== WebSocket.OPEN || !owner.offer) {
      return send(client, { type: "gone" });
    }
    const { offer } = owner;
    pending.delete(offer.key);
    owner.offer = null;
    client.partner = owner;
    owner.partner = client;
    const subject = "b" + offer.board + "-p" + randomUUID();
    rooms.add(subject);
    owner.room = client.room = subject;
    const entry = { ...offer, subject };
    send(client, { type: "matched", entry, guest: true });
    send(owner, { type: "matched", entry, guest: false });
    broadcast();
  }
  function handle(client, message) {
    const { type, key, board, title, sample } = message;
    if (type === "cancel") return clear(client);
    if (client.partner || client.offer) return send(client, { type: "busy" });
    if (type === "join") return match(client, pending.get(key));
    if (
      type !== "create" ||
      !Number.isInteger(board) ||
      board < 0 ||
      board >= boardCount ||
      typeof title !== "string" ||
      !title.trim() ||
      title.length > 48 ||
      /[\u0000-\u001F]/.test(title)
    ) {
      return send(client, { type: "invalid" });
    }
    if (sample !== undefined) {
      if (!new RegExp("^b" + board + "-[0-9]{1,4}$").test(sample)) return send(client, { type: "invalid" });
      const other = [...pending.values()].find((c) => c.offer.sample === sample);
      if (other) return match(client, other);
    }
    client.offer = { key: randomUUID(), board, title: title.trim(), sample };
    pending.set(client.offer.key, client);
    send(client, { type: "waiting", entry: client.offer });
    broadcast();
  }
  function accept(client) {
    clients.add(client);
    client.on("error", () => client.terminate());
    client.on("close", () => {
      clients.delete(client);
      clear(client);
    });
    client.on("message", (bytes, binary) => {
      if (binary || bytes.length > 1024) return client.close(1009);
      try {
        handle(client, JSON.parse(bytes.toString()));
      } catch {
        client.close(1007);
      }
    });
    list(client);
  }
  return { accept, has: (key) => rooms.has(key) };
}
