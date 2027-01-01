const liveLeaseMs = 90000; // Same deadline as sonora_private.live_action.

// pagehide cannot wait for the SDK's asynchronous session lookup. Keep the
// headers from this tab's latest authenticated Live RPC in memory so cancelling
// can start synchronously. The destination and operation are fixed.
export function liveTransport(base, transport, echoRoom = false) {
  const endpoint = base + "/rest/v1/rpc/" + (echoRoom ? "sonora_echo_room" : "sonora_live");
  const close = echoRoom ? "leave" : "cancel";
  const active = echoRoom ? ["enter", "pulse"] : ["create", "join", "random", "next", "pulse"];
  let prepared;
  function request(input, init) {
    if (String(input) === endpoint && init?.method === "POST" && typeof init.body === "string") {
      const { operation, instance } = JSON.parse(init.body);
      if (instance && active.includes(operation))
        prepared = { instance, headers: new Headers(init.headers) };
      if (operation === close) return transport(input, { ...init, keepalive: true });
    }
    return transport(input, init);
  }
  function cancel(instance, key) {
    if (!key || !prepared || prepared.instance !== instance) return null;
    const { headers } = prepared;
    prepared = null;
    return transport(endpoint, {
      method: "POST", headers, keepalive: true, credentials: "omit", redirect: "error",
      referrerPolicy: "no-referrer", cache: "no-store",
      body: JSON.stringify({ operation: close, instance, target: key }),
    });
  }
  function clear(instance) {
    if (prepared?.instance === instance) prepared = null;
  }
  return { request, cancel, clear };
}

// A killed tab can disappear without pagehide. Only an open tab can hold its
// Web Lock. A marker alone never authorizes a cancellation: the RPC also
// checks the signed-in owner, tab instance and ticket. No titles or credentials.
export function waitingTab(instance, locks, storage) {
  const name = "voiceconnect.waiting.v1";
  let current;
  function forget(key) {
    try {
      if (JSON.parse(storage.getItem(name))?.key === key) storage.removeItem(name);
    } catch {}
  }
  function remember(key) {
    try {
      storage.setItem(name, JSON.stringify({ instance, key, until: Date.now() + liveLeaseMs,
        random: current.random || undefined }));
    } catch {}
  }
  function track(key, random = false) {
    if (current?.key === key) {
      if (current?.locked) remember(key);
      return;
    }
    current?.release();
    current = null;
    if (!key) return;
    const ticket = { key, random };
    current = ticket;
    const end = new Promise(resolve => { ticket.release = resolve; });
    locks.request(name + "." + key, () => {
      if (current !== ticket) return;
      ticket.locked = true;
      remember(key);
      return end;
    }).catch(() => {});
  }
  async function recover(rows, cancel) {
    if (current) return rows;
    try {
      const marker = JSON.parse(storage.getItem(name));
      if (!marker) return rows;
      const { key, instance: owner, until } = marker;
      if (!Number.isFinite(until) || until <= Date.now()) {
        forget(key);
        return rows;
      }
      if (typeof key !== "string" || typeof owner !== "string" ||
          (marker.random !== true && !rows.some(row => row.key === key))) return rows;
      // Returning to the lobby starts a refresh while Next is exchanging
      // tickets. Only a different tab may recover an abandoned private ticket.
      if (marker.random && owner === instance) return rows;
      await locks.request(name + "." + key, { ifAvailable: true }, async lock => {
        if (!lock || JSON.parse(storage.getItem(name))?.key !== key) return;
        if (await cancel(owner, key)) forget(key);
      });
      // Another tab of this same anonymous session cannot join its own offer.
      return rows.filter(row => row.key !== key);
    } catch {
      return rows;
    }
  }
  return { track, forget, recover };
}

// No microphone or peer addresses in the lobby. Only the two matched clients get a private topic.
export function liveApi(client, identify, transport) {
  const instance = crypto.randomUUID();
  let tab;
  try {
    if (globalThis.navigator?.locks) tab = waitingTab(instance, navigator.locks, localStorage);
  } catch {}
  async function action({ type, board, title, sample, key, language }) {
    if (type === "cancel" && transport) {
      try {
        const response = await transport.cancel(instance, key);
        if (response?.ok) {
          tab?.forget(key);
          return { type: "gone" };
        }
      } catch {
        // If the page is still open, retry through the SDK with fresh auth.
      }
    }
    if (type === "create" || type === "join" || type === "random") await identify();
    const result = await client.rpc("sonora_live", {
      operation: type, instance, target: key, section: board,
      label: type === "random" ? language ?? null : title, example: sample,
    });
    if (result.error) {
      if (type !== "pulse") transport?.clear(instance);
      throw result.error;
    }
    if (!result.data?.entry) transport?.clear(instance);
    if (key && result.data?.type !== "waiting" && !(type === "pulse" && result.data?.entry?.random))
      tab?.forget(key);
    return result.data;
  }
  async function list() {
    const result = await client.from("sonora_offers").select("key,board,title,sample,expires_at")
      .order("created_at", { ascending: false }).limit(200).abortSignal(AbortSignal.timeout(10000));
    if (result.error) throw result.error;
    if (!tab) return result.data;
    return tab.recover(result.data, async (owner, key) => {
      const { data, error } = await client.rpc("sonora_live", {
        operation: "cancel", instance: owner, target: key,
      }).abortSignal(AbortSignal.timeout(5000));
      return !error && data?.type === "gone";
    });
  }
  async function relay(entry) {
    const requested = Date.now();
    const { data, error } = await client.functions.invoke("sonora-turn", {
      body: { instance, ticket: entry.key, room: entry.subject.split(":")[1] },
      signal: AbortSignal.timeout(25000),
    });
    if (error?.context?.status === 429) throw Error("relayLimit");
    if (error || !Number.isInteger(data?.ttl) || data.ttl < 60 || data.ttl > 600)
      throw Error("relayUnavailable");
    return { config: relayConfig(data.iceServers), expires: requested + data.ttl * 1000 };
  }
  return { action, list, relay, track: tab?.track };
}

export function createCloudLobby(api, receive, inLobby) {
  let active = null, timer, refreshing = false, reload = false, epoch = 0, checking = false;
  // Realtime announces inserts/deletes, but a lease expiring is not a DELETE.
  // Revalidate visible cards before expiry, and prune even if a fetch stalls.
  const retired = new Map();
  let listed = [], expiryTimer, refreshTimer, waitingUntil;
  function reconcile(entries = listed, notify = false) {
    const now = Date.now();
    for (const [key, until] of retired) if (until <= now) retired.delete(key);
    const next = entries.filter(e => e.key !== active?.entry.key && !retired.has(e.key) &&
      Date.parse(e.expires_at) > now);
    clearTimeout(expiryTimer);
    const changed = next.length !== listed.length;
    listed = next;
    if (next.length && inLobby()) {
      const remaining = Math.min(...next.map(e => Date.parse(e.expires_at))) - now;
      expiryTimer = setTimeout(() => reconcile(), remaining + 1);
    }
    if (notify || changed) receive({ type: "offers", entries: next });
  }
  function retire(key) {
    if (!key) return;
    // A snapshot requested before cancellation must not bring a ticket back.
    retired.set(key, Date.now() + liveLeaseMs);
    reconcile();
  }
  function pause() {
    clearTimeout(refreshTimer);
    clearTimeout(expiryTimer);
  }
  function schedule() {
    clearTimeout(timer);
    // Unlike topic invitations, private matching never emits a public DELETE.
    // Poll only participants, slowing down again after they have met.
    if (active) timer = setTimeout(pulse, active.entry.random
      ? (active.type === "waiting" ? 2400 : 6000) : 20000);
  }
  function clear() {
    epoch++;
    active = null;
    api.track?.();
    clearTimeout(timer);
  }
  function accept(result) {
    if (result.type !== "waiting" && result.type !== "matched") {
      retire(active?.entry.key);
      clear();
      receive(result);
      return;
    }
    const changed = active?.type !== result.type;
    active = result;
    if (result.type === "waiting") waitingUntil = Date.now() + liveLeaseMs;
    const tracked = result.type === "waiting" || result.entry.random;
    api.track?.(tracked ? result.entry.key : undefined, !!result.entry.random);
    if (changed) retire(result.entry.key);
    schedule();
    if (changed) receive(result);
  }
  async function pulse() {
    if (!active || checking) return;
    clearTimeout(timer);
    checking = true;
    const version = epoch;
    try {
      const result = await api.action({ type: "pulse", key: active.entry.key });
      if (version === epoch) accept(result);
    } catch {
      if (version !== epoch) return;
      if (active?.type === "waiting" && Date.now() >= waitingUntil) accept({ type: "gone" });
      else timer = setTimeout(pulse, 5000);
    } finally {
      checking = false;
      if (active && version !== epoch) schedule();
    }
  }
  async function load() {
    clearTimeout(refreshTimer);
    reconcile();
    if (!inLobby()) return;
    if (refreshing) { reload = true; return; }
    refreshing = true;
    try {
      reconcile(await api.list(), true);
    } catch {
      receive({ type: "unavailable" });
    } finally {
      refreshing = false;
      if (reload) { reload = false; load(); }
      else if (inLobby() && listed.length) {
        const remaining = Math.min(...listed.map(e => Date.parse(e.expires_at))) - Date.now();
        refreshTimer = setTimeout(load, Math.max(5000, Math.min(25000, remaining - 5000)));
      }
    }
  }
  async function send(message) {
    if (message.type === "cancel") {
      const key = active?.entry.key;
      retire(key);
      clear();
      if (key) await api.action({ type: "cancel", key }).catch(() => {});
      await load();
      return;
    }
    if (message.type === "next") {
      if (!active?.entry.random || active.type !== "matched" || active.entry.key !== message.key) return;
      // The server releases the previous room and starts the new search
      // under the same lock. A late pulse cannot restore the old peer.
      clear();
    }
    const version = ++epoch;
    try {
      let result = await api.action(message);
      if (message.type === "next" && result.type === "gone" && version === epoch) {
        // Both users can press Next simultaneously. Only one can remove the room.
        result = await api.action({ type: "random", board: message.board, language: message.language });
      }
      if (version !== epoch) {
        if (result.entry) {
          retire(result.entry.key);
          await api.action({ type: "cancel", key: result.entry.key }).catch(() => {});
        }
        return;
      }
      if (result.type === "gone") retire(message.key);
      accept(result);
      await load();
    } catch {
      if (message.type === "next") await api.action({ type:"cancel", key:message.key }).catch(() => {});
      if (version === epoch) receive({ type: "invalid" });
    }
  }
  function changed(event) {
    const removed = event?.eventType === "DELETE" && event.old?.key;
    if (removed) retire(removed);
    if (active && (!event || removed === active.entry.key)) pulse();
    load();
  }
  return { send, changed, load, pause, relay: api.relay };
}

// Never send a TURN credential to an arbitrary endpoint, even on a malformed response.
export function relayConfig(servers) {
  const valid = (url) => typeof url === "string" &&
    /^turns?:turn\.cloudflare\.com:(?:80|443|3478|5349)\?transport=(?:tcp|udp)$/.test(url);
  if (!Array.isArray(servers) || !servers.length ||
      !servers.every((s) => typeof s?.username === "string" && s.username &&
        typeof s.credential === "string" && s.credential &&
        Array.isArray(s.urls) && s.urls.length && s.urls.every(valid))) throw Error("relayUnavailable");
  return { iceServers: servers, iceTransportPolicy: "relay" };
}

export function relayCandidate(value) {
  if (typeof value !== "string" || !/\styp relay(?: |$)/.test(value) || /[\r\n]/.test(value)) return "";
  return value.replace(/ raddr \S+/g, " raddr 0.0.0.0").replace(/ rport \d+/g, " rport 0");
}

export function relayDescription({ type, sdp }) {
  const lines = sdp.split(/\r?\n/).map((line) => {
    if (line.startsWith("a=candidate:")) return relayCandidate(line);
    if (line.startsWith("a=remote-candidates:")) return "";
    return line;
  });
  return { type, sdp: lines.filter(Boolean).join("\r\n") + "\r\n" };
}

// WebRTC carries both voice tracks. Realtime Broadcast carries only negotiation messages.
export function connectCloudPair(client, first, { subject, stream, onRemote, onState, relay, renew }) {
  if (!subject?.startsWith("sonora-call:")) throw Error("Not a matched private room");
  function configFor(lease) {
    if (!Number.isFinite(lease?.expires) || lease.expires <= Date.now() + 15000) throw Error("relayUnavailable");
    return relayConfig(lease.config?.iceServers);
  }
  const pc = new RTCPeerConnection(configFor(relay));
  if (pc.getConfiguration().iceTransportPolicy !== "relay") {
    pc.close();
    throw Error("relayUnavailable");
  }
  const channel = client.channel(subject, { config: { private: true, broadcast: { ack: true } } });
  const candidates = [];
  let closed = false, offered = false, connected = false, joined = false;
  let processing = Promise.resolve(), ready, deadline, disconnected;
  let expiry, renewal, negotiating = false, generation = 0, remoteGeneration = -1;
  // Renew well before the first allocation expires. Either peer can request a
  // rotation but only the host offers, preventing simultaneous ICE restarts.
  function arm(lease) {
    clearTimeout(expiry);
    clearTimeout(renewal);
    const remaining = lease.expires - Date.now();
    expiry = setTimeout(() => fail("relayUnavailable"), Math.max(0, remaining - 5000));
    renewal = setTimeout(() => {
      if (!connected || closed) return;
      if (first) rotate().catch(() => fail("relayUnavailable"));
      else send({ refresh: true, generation });
    }, Math.max(10000, remaining - 120000));
  }
  async function replaceLease() {
    try {
      const next = await renew();
      if (closed) return false;
      pc.setConfiguration(configFor(next));
      relay = next;
      arm(next);
      return true;
    } catch (error) {
      fail(error?.message === "relayLimit" ? "relayLimit" : "relayUnavailable");
      return false;
    }
  }
  async function rotate() {
    if (closed || !connected || negotiating || !first) return;
    negotiating = true;
    if (!(await replaceLease())) return;
    generation++;
    await pc.setLocalDescription(await pc.createOffer({ iceRestart: true }));
    deadline = setTimeout(() => fail("relayUnavailable"), 45000);
    await send({ generation, description: relayDescription(pc.localDescription) });
  }
  function send(payload) {
    if (!joined || closed) return;
    return channel.send({ type: "broadcast", event: "signal", payload })
      .then((status) => { if (status !== "ok" && !closed && !connected) fail(); })
      .catch(() => { if (!closed && !connected) fail(); });
  }
  function close() {
    if (closed) return;
    const leaving = send({ bye: true });
    closed = true;
    clearInterval(ready);
    clearTimeout(deadline);
    clearTimeout(disconnected);
    clearTimeout(expiry);
    clearTimeout(renewal);
    pc.onicecandidate = pc.ontrack = pc.onconnectionstatechange = null;
    pc.close();
    stream.getTracks().forEach((track) => track.stop());
    Promise.resolve(leaving).then(() => client.removeChannel(channel)).catch(() => {});
  }
  function fail(reason = "pairError") {
    if (closed) return;
    close();
    onState(reason);
  }
  async function receive(data) {
    if (closed || !data) return;
    if (data.bye) { fail("ended"); return; }
    if (data.refresh && first && data.generation === generation && relay.expires - Date.now() < 300000)
      return rotate();
    if (data.ready && first && !offered) {
      offered = true;
      onState("connecting");
      await pc.setLocalDescription(await pc.createOffer());
      await send({ generation, description: relayDescription(pc.localDescription) });
    } else if (data.description && Number.isInteger(data.generation) && data.generation === remoteGeneration + 1 &&
               data.description.type === (first ? "answer" : "offer")) {
      if (first && data.generation !== generation) return;
      if (!first && data.generation > 0) {
        if (!connected || relay.expires - Date.now() > 300000) return;
        if (!(await replaceLease())) return;
        generation = data.generation;
      }
      if (!connected) onState("connecting");
      await pc.setRemoteDescription(relayDescription(data.description));
      remoteGeneration = data.generation;
      while (candidates.length) {
        const queued = candidates.shift();
        if (queued.generation === remoteGeneration) await pc.addIceCandidate(queued.ice);
      }
      if (!first) {
        await pc.setLocalDescription(await pc.createAnswer());
        await send({ generation, description: relayDescription(pc.localDescription) });
      } else if (negotiating) {
        clearTimeout(deadline);
        negotiating = false;
      }
    } else if (data.ice && relayCandidate(data.ice.candidate)) {
      if (pc.remoteDescription && data.generation === remoteGeneration) await pc.addIceCandidate(data.ice);
      else if (data.generation === remoteGeneration + 1 && candidates.length < 64) candidates.push(data);
    }
  }
  pc.ontrack = ({ track, receiver }) => {
    if (closed || track.kind !== "audio") return;
    // Ask for conversational playout. The browser still adapts to network jitter.
    try {
      if (receiver && "jitterBufferTarget" in receiver) receiver.jitterBufferTarget = 0;
    } catch {}
    onRemote(new MediaStream([track]));
  };
  pc.onicecandidate = ({ candidate }) => {
    if (candidate?.type !== "relay") return;
    const safe = relayCandidate(candidate.candidate);
    if (safe) send({ generation, ice: { ...candidate.toJSON(), candidate: safe } });
  };
  pc.onconnectionstatechange = () => {
    if (closed) return;
    const state = pc.connectionState;
    if (state === "connected") {
      connected = true;
      clearInterval(ready);
      if (!negotiating) clearTimeout(deadline);
      clearTimeout(disconnected);
      onState("connected");
    } else if (state === "failed") fail();
    else if (state === "disconnected") {
      onState("connecting");
      clearTimeout(disconnected);
      disconnected = setTimeout(() => fail("ended"), 12000);
    }
  };
  const audio = stream.getAudioTracks().map((track) => ({ track, sender: pc.addTrack(track, stream) }));
  let switching = Promise.resolve();
  function mute(muted) {
    // Disable capture immediately in the caller and detach the outgoing RTP
    // source here. Serialize quick toggles so a late promise cannot unmute.
    switching = switching.then(async () => {
      if (closed) return;
      await Promise.all(audio.map(({ sender, track }) => sender.replaceTrack(muted ? null : track)));
    }).catch(() => fail());
  }
  arm(relay);
  deadline = setTimeout(fail, 120000);
  channel.on("broadcast", { event: "signal" }, ({ payload }) => {
    processing = processing.then(() => receive(payload)).catch(() => fail());
  }).subscribe((status) => {
    if (closed) return;
    joined = status === "SUBSCRIBED";
    if (!joined) {
      if (!connected) fail();
      return;
    }
    // The guest repeats readiness until the host subscribes, regardless of click order.
    if (!first && !connected) {
      clearInterval(ready);
      send({ ready: true });
      ready = setInterval(() => { if (!pc.remoteDescription) send({ ready: true }); }, 1800);
    }
  });
  return {
    close, mute, sendFrame() {},
    get mode() { return connected ? "relay" : ""; },
    get renewalCount() { return Math.max(0, remoteGeneration); },
    async routeTypes() {
      const stats = await pc.getStats();
      const transport = [...stats.values()].find((s) => s.type === "transport" && s.selectedCandidatePairId);
      const pair = stats.get(transport?.selectedCandidatePairId);
      return [stats.get(pair?.localCandidateId)?.candidateType, stats.get(pair?.remoteCandidateId)?.candidateType];
    },
  };
}
