// A public invitation and a private call have different keys. Only the matched
// pair receive the call key. Leaving the page removes the invitation.
import { randomInt, randomUUID } from "node:crypto";
import { WebSocket } from "ws";

export function createInvitations(send, boardCount, chatLanguages) {
  const clients = new Set(),
    pending = new Map(),
    rooms = new Set();
  function list(client) {
    const entries = [];
    for (const owner of pending.values()) if (owner !== client && !owner.offer.random) entries.unshift(owner.offer);
    send(client, { type: "offers", entries });
  }
  function broadcast() {
    for (const socket of clients) list(socket);
  }
  function clear(client) {
    if (client.offer) {
      pending.delete(client.offer.key);
      const visible = !client.offer.random;
      client.offer = null;
      client.skip = null;
      if (visible) broadcast();
    }
    if (client.partner) {
      const peer = client.partner;
      rooms.delete(client.room);
      client.partner = peer.partner = client.room = peer.room = null;
      client.matched = peer.matched = null;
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
    const subject = "b" + (offer.board ?? 0) + "-p" + randomUUID();
    rooms.add(subject);
    owner.room = client.room = subject;
    const entry = { ...offer, subject };
    client.matched = owner.matched = entry;
    owner.skip = null;
    send(client, { type: "matched", entry, guest: true });
    send(owner, { type: "matched", entry, guest: false });
    if (!entry.random) broadcast();
  }
  function randomMatch(client, board, skip, language) {
    if (language !== null && !chatLanguages.has(language)) return send(client, { type: "invalid" });
    if (board !== null && (!Number.isInteger(board) || board < 0 || board >= boardCount))
      return send(client, { type: "invalid" });
    const choices = [...pending.values()].filter(other =>
      other.offer.random && other.offer.board === board && other.offer.language === language &&
      other !== skip && other.skip !== client);
    if (choices.length) return match(client, choices[randomInt(choices.length)]);
    client.skip = skip;
    client.offer = { key: randomUUID(), board, title: "Live", random: true, language };
    pending.set(client.offer.key, client);
    send(client, { type: "waiting", entry: client.offer });
  }
  function handle(client, message) {
    const { type, key, board, title, sample } = message;
    if (type === "cancel") return clear(client);
    if (type === "next") {
      if (!client.matched?.random || !client.partner || client.matched.key !== key)
        return send(client, {type:"gone"});
      const previous = client.partner, scope = client.matched.board, language = client.matched.language;
      clear(client);
      return randomMatch(client, scope, previous, language);
    }
    if (client.partner || client.offer) return send(client, { type: "busy" });
    if (type === "random") return randomMatch(client, board ?? null, null, message.language ?? null);
    if (type === "join") {
      const owner = pending.get(key);
      return match(client, owner?.offer.random ? null : owner);
    }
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
