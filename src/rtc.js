// Only for the local edition served by serve.mjs. The server selects ONE audio
// route before participants start talking. No external discovery or relay service.
function connectLocalPair({ subject, stream, onRemote, onFrame, onState }) {
  const url = new URL("/pair", location.href);
  url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
  url.searchParams.set("subject", subject);
  const socket = new WebSocket(url);
  socket.binaryType = "arraybuffer";
  let pc = null,
    remote = null,
    closed = false,
    route = "",
    pendingIce = [],
    tasks = Promise.resolve();
  function send(value) {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(value));
  }
  function releaseRtc() {
    if (!pc) return;
    pc.onconnectionstatechange = pc.ontrack = pc.onicecandidate = null;
    pc.close();
    pc = null;
  }
  function close() {
    if (closed) return;
    closed = true;
    socket.onmessage = socket.onclose = socket.onerror = null;
    socket.close();
    releaseRtc();
    stream.getTracks().forEach((t) => t.stop());
  }
  function failed(reason = "pairError") {
    if (closed) return;
    close();
    onState(reason);
  }
  function beginRtc() {
    pc = new RTCPeerConnection({ iceServers: [] });
    pc.onicecandidate = (e) => {
      if (e.candidate && !closed) send({ type: "signal", ice: e.candidate });
    };
    pc.onconnectionstatechange = () => {
      const state = pc.connectionState;
      if (state === "connected") {
        if (route === "direct") onState("connected");
        else send({ type: "ready" });
      }
      if (state === "failed") route ? failed() : send({ type: "fallback" });
      if (state === "disconnected" && route) onState("connecting");
    };
    pc.ontrack = (e) => {
      if (!closed && e.track.kind === "audio") remote = new MediaStream([e.track]);
    };
    stream.getAudioTracks().forEach((t) => pc.addTrack(t, stream));
  }
  async function receive({ type, first, description, ice, mode }) {
    if (closed) return;
    if (type === "departed") {
      failed("ended");
      return;
    }
    if (type === "route" && !route) {
      route = mode;
      if (mode === "loopback") releaseRtc();
      else if (remote) onRemote(remote);
      else return failed();
      onState("connected");
      return;
    }
    if (route) return;
    if (type === "pair") {
      onState("connecting");
      beginRtc();
      if (first) {
        await pc.setLocalDescription(await pc.createOffer());
        send({ type: "signal", description: pc.localDescription });
      }
      return;
    }
    if (description) {
      await pc.setRemoteDescription(description);
      while (pendingIce.length) await pc.addIceCandidate(pendingIce.shift());
      if (description.type === "offer") {
        await pc.setLocalDescription(await pc.createAnswer());
        send({ type: "signal", description: pc.localDescription });
      }
    } else if (ice) {
      if (pc.remoteDescription) await pc.addIceCandidate(ice);
      else pendingIce.push(ice);
    }
  }
  socket.onmessage = (e) => {
    if (e.data instanceof ArrayBuffer) {
      if (route === "loopback" && !closed) onFrame(new Int16Array(e.data));
      return;
    }
    tasks = tasks
      .then(() => receive(JSON.parse(e.data)))
      .catch(() => (route ? failed() : send({ type: "fallback" })));
  };
  socket.onerror = () => failed();
  socket.onclose = () => failed(route ? "ended" : "pairError");
  function sendFrame(pcm) {
    if (
      route !== "loopback" ||
      closed ||
      socket.readyState !== WebSocket.OPEN ||
      socket.bufferedAmount > 65536
    )
      return;
    const samples = new Int16Array(pcm.length);
    for (let i = 0; i < samples.length; i++)
      samples[i] = Math.max(-32768, Math.min(32767, Math.round(pcm[i] * 32767)));
    socket.send(samples);
  }
  return {
    close,
    sendFrame,
    get mode() {
      return route;
    },
  };
}
