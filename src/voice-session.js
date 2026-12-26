// Capture is downstream of the live sound path and does not gate playback.
function createDuplex({
  ctx,
  notify,
  onMessage,
  updateMessage,
  finishMessage,
  subject,
  connect = connectLocalPair,
  prepareRelay,
  worklet,
  micMuted,
  earMuted,
  openInput = (options) => navigator.mediaDevices.getUserMedia(options),
}) {
  let ended = false,
    link = null,
    local = null,
    streamNode = null,
    remoteNode = null,
    receiver = null,
    remoteGain = null;
  let state = "permission",
    nextAudio = 0;
  let micOff = micMuted,
    earOff = earMuted;
  const channels = [];
  const levels = { mine: 0, other: 0 };
  const tracker = createTurnTracker({
    begin(owner, at) {
      return onMessage(owner, at);
    },
    chunk(row, block, rms) {
      updateMessage(row, block, rms, ctx.sampleRate);
    },
    finish(row) {
      finishMessage(row, ctx.sampleRate);
    },
  });
  function setState(next) {
    if (ended) return;
    if (["ended", "noMic", "pairError", "relayLimit", "relayUnavailable"].includes(next)) {
      close();
      notify(next);
      return;
    }
    state = next;
    notify(next);
  }
  function listen(owner, source) {
    const processor = new AudioWorkletNode(ctx, "speech-frames", {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [1],
    });
    processor.port.onmessage = ({ data }) => {
      if (ended || state !== "connected") return;
      if (owner === "mine") {
        if (micOff) data.pcm.fill(0);
        link?.sendFrame(data.pcm);
        if (micOff) return;
      }
      let power = 0;
      for (const v of data.pcm) power += v * v;
      levels[owner] = Math.min(1, Math.sqrt(power / data.pcm.length) * 9);
      tracker.push(owner, data.pcm, data.at);
    };
    source.connect(processor);
    processor.connect(ctx.destination);
    channels.push(processor);
  }
  // Keep the local fallback at a fixed 20 ms cadence. Discard stale queued
  // playback after a suspension rather than replaying it late.
  function onFrame(samples) {
    if (ended || state !== "connected" || !samples.length) return;
    const pcm = new Float32Array(samples.length);
    let power = 0;
    for (let i = 0; i < samples.length; i++) {
      pcm[i] = samples[i] / 32768;
      power += pcm[i] * pcm[i];
    }
    levels.other = Math.min(1, Math.sqrt(power / pcm.length) * 9);
    if (!remoteGain) {
      remoteGain = ctx.createGain();
      remoteGain.gain.value = earOff ? 0 : 1;
      remoteGain.connect(ctx.destination);
    }
    const at = ctx.currentTime;
    if (nextAudio < at - 0.002 || nextAudio > at + 0.12) nextAudio = at + 0.032;
    if (ctx.state === "running") {
      const b = ctx.createBuffer(1, pcm.length, pcm.length * 50);
      b.copyToChannel(pcm, 0);
      const src = ctx.createBufferSource();
      src.buffer = b;
      src.connect(remoteGain);
      src.start(nextAudio);
      nextAudio += 0.02;
    }
    tracker.push("other", pcm, at * 1000);
  }
  function remote(sound) {
    if (ended) return;
    // Keep Chromium pulling the remote WebRTC audio into Web Audio. Only the
    // gain node below is audible, so muting and playback still use one path.
    receiver = new Audio();
    receiver.muted = true;
    receiver.srcObject = sound;
    receiver.play().catch(() => {});
    remoteNode = ctx.createMediaStreamSource(sound);
    remoteGain = ctx.createGain();
    remoteGain.gain.value = earOff ? 0 : 1;
    // Independent audible branch: never wait for VAD, captions, rendering or a final message.
    remoteNode.connect(remoteGain);
    remoteGain.connect(ctx.destination);
    listen("other", remoteNode);
  }
  function muteMic(flag) {
    micOff = flag;
    local?.getAudioTracks().forEach((t) => (t.enabled = !micOff));
    link?.mute?.(micOff);
    if (micOff) {
      levels.mine = 0;
      tracker.close("mine");
    }
  }
  function muteEar(flag) {
    earOff = flag;
    if (remoteGain) remoteGain.gain.value = earOff ? 0 : 1;
  }
  function close() {
    if (ended) return;
    ended = true;
    link?.close();
    local?.getTracks().forEach((t) => t.stop());
    for (const processor of channels) {
      processor.port.onmessage = null;
      processor.port.close();
      processor.disconnect();
    }
    streamNode?.disconnect();
    remoteNode?.disconnect();
    if (receiver) {
      receiver.pause();
      receiver.srcObject = null;
      receiver = null;
    }
    remoteGain?.disconnect();
    tracker.close();
    levels.mine = levels.other = 0;
  }
  async function start() {
    let relay;
    if (prepareRelay) {
      setState("checkingRelay");
      try {
        relay = await prepareRelay();
        if (ended) return;
        setState("permission");
      } catch (e) {
        setState(e?.message === "relayLimit" ? "relayLimit" : "relayUnavailable");
        return;
      }
    }
    try {
      await worklet();
      if (ended) return;
      const mic = await openInput({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
      if (ended) {
        mic.getTracks().forEach((t) => t.stop());
        return;
      }
      local = mic;
      muteMic(micOff);
      local
        .getAudioTracks()
        .forEach((t) => t.addEventListener("ended", () => setState("ended"), { once: true }));
      streamNode = ctx.createMediaStreamSource(local);
      listen("mine", streamNode);
      setState("waiting");
      link = connect({ subject, stream: local, onFrame, onRemote: remote, onState: setState,
        relay, renew: prepareRelay });
      if (micOff) link.mute?.(true);
    } catch {
      setState(local ? "pairError" : "noMic");
    }
  }
  return {
    start,
    muteMic,
    muteEar,
    levels,
    close,
    get renewalCount() { return link?.renewalCount ?? 0; },
    routeTypes: () => link?.routeTypes?.(),
    get state() {
      return state;
    },
    get route() {
      return link?.mode;
    },
  };
}
