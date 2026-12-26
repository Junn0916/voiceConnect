// No microphone or peer addresses in the lobby. Only the two matched clients get a private topic.
export function liveApi(client, identify) {
  const instance = crypto.randomUUID();
  async function action({ type, board, title, sample, key }) {
    if (type === "create" || type === "join") await identify();
    const result = await client.rpc("sonora_live", {
      operation: type, instance, target: key, section: board, label: title, example: sample,
    });
    if (result.error) throw result.error;
    return result.data;
  }
  async function list() {
    const result = await client.from("sonora_offers").select("key,board,title,sample")
      .order("created_at", { ascending: false }).limit(200);
    if (result.error) throw result.error;
    return result.data;
  }
  return { action, list };
}

export function createCloudLobby(api, receive, inLobby) {
  let active = null, timer, refreshing = false, reload = false, epoch = 0, checking = false;
  function schedule() {
    clearTimeout(timer);
    if (active) timer = setTimeout(pulse, 20000);
  }
  function clear() {
    epoch++;
    active = null;
    clearTimeout(timer);
  }
  function accept(result) {
    if (result.type !== "waiting" && result.type !== "matched") {
      clear();
      receive(result);
      return;
    }
    const changed = active?.type !== result.type;
    active = result;
    schedule();
    if (changed) receive(result);
  }
  async function pulse() {
    if (!active || checking) return;
    checking = true;
    const version = epoch;
    try {
      const result = await api.action({ type: "pulse", key: active.entry.key });
      if (version === epoch) accept(result);
    } catch {
      if (version === epoch) timer = setTimeout(pulse, 5000);
    } finally {
      checking = false;
      if (active && version !== epoch) schedule();
    }
  }
  async function load() {
    if (!inLobby()) return;
    if (refreshing) { reload = true; return; }
    refreshing = true;
    try {
      const entries = await api.list();
      const own = active?.entry?.key;
      receive({ type: "offers", entries: entries.filter((entry) => entry.key !== own) });
    } catch {
      receive({ type: "unavailable" });
    } finally {
      refreshing = false;
      if (reload) { reload = false; load(); }
    }
  }
  async function send(message) {
    if (message.type === "cancel") {
      const key = active?.entry.key;
      clear();
      if (key) await api.action({ type: "cancel", key }).catch(() => {});
      await load();
      return;
    }
    const version = ++epoch;
    try {
      const result = await api.action(message);
      if (version !== epoch) {
        if (result.entry) await api.action({ type: "cancel", key: result.entry.key });
        return;
      }
      accept(result);
      await load();
    } catch {
      if (version === epoch) receive({ type: "invalid" });
    }
  }
  function changed(event) {
    if (active && (!event || (event.eventType === "DELETE" && event.old.key === active.entry.key))) pulse();
    load();
  }
  return { send, changed, load };
}

// WebRTC carries both voice tracks. Realtime Broadcast carries only negotiation messages.
export function connectCloudPair(client, first, { subject, stream, onRemote, onState }) {
  if (!subject?.startsWith("sonora-call:")) throw Error("Not a matched private room");
  const channel = client.channel(subject, { config: { private: true, broadcast: { ack: true } } });
  const pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }] });
  const candidates = [];
  let closed = false, offered = false, connected = false, joined = false;
  let processing = Promise.resolve(), ready, deadline, disconnected;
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
    if (data.ready && first && !offered) {
      offered = true;
      onState("connecting");
      await pc.setLocalDescription(await pc.createOffer());
      await send({ description: pc.localDescription });
    } else if (data.description && !pc.remoteDescription &&
               data.description.type === (first ? "answer" : "offer")) {
      onState("connecting");
      await pc.setRemoteDescription(data.description);
      while (candidates.length) await pc.addIceCandidate(candidates.shift());
      if (!first) {
        await pc.setLocalDescription(await pc.createAnswer());
        await send({ description: pc.localDescription });
      }
    } else if (data.ice) {
      if (pc.remoteDescription) await pc.addIceCandidate(data.ice);
      else if (candidates.length < 64) candidates.push(data.ice);
    }
  }
  pc.ontrack = ({ track }) => {
    if (!closed && track.kind === "audio") onRemote(new MediaStream([track]));
  };
  pc.onicecandidate = ({ candidate }) => { if (candidate) send({ ice: candidate.toJSON() }); };
  pc.onconnectionstatechange = () => {
    if (closed) return;
    const state = pc.connectionState;
    if (state === "connected") {
      connected = true;
      clearInterval(ready);
      clearTimeout(deadline);
      clearTimeout(disconnected);
      onState("connected");
    } else if (state === "failed") fail();
    else if (state === "disconnected") {
      onState("connecting");
      clearTimeout(disconnected);
      disconnected = setTimeout(() => fail("ended"), 12000);
    }
  };
  for (const track of stream.getAudioTracks()) pc.addTrack(track, stream);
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
  return { close, sendFrame() {}, get mode() { return connected ? "direct" : ""; } };
}
