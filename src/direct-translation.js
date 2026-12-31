// Keep only a session grant in memory. A renewed grant reuses today's ledger.
async function translationAllowance(ledger, hours, credential, accept) {
  if (
    !credential ||
    !/^ek_[A-Za-z0-9._-]{6,2045}$/.test(credential.value) ||
    !Number.isSafeInteger(credential.expires) ||
    credential.expires * 1000 <= Date.now()
  )
    throw Error();
  const record = await ledger.begin(hours, accept);
  if (!record || !accept()) throw Error();
  const end = Math.min(record.until, Date.now() + 2 * hourMs, credential.expires * 1000);
  if (end <= Date.now()) throw Error();
  let active = true,
    token = credential?.value || "",
    left = record.left;
  return {
    end,
    until: record.until,
    maximum: record.maximum,
    get left() {
      return left;
    },
    close() {
      active = false;
      token = "";
    },
    refresh() {
      const current = ledger.current();
      if (!current || current.start !== record.start || current.hours !== record.hours) return false;
      left = current.left;
      return left > 0 || current.shared > 0;
    },
    // Only called by the separate final Share confirmation. Never exports a project key.
    async sponsor(amount, renew, commit) {
      const send = (r) => {
        if (!active || !token || Date.now() + 10000 >= end || !r || r.start !== record.start)
          throw Object.assign(Error("expired"), { rejected: true });
        return commit({ token, expires: end, until: r.until, left: r.left });
      };
      if (renew) return send(ledger.current());
      return ledger.pledge(record.start, amount, send);
    },
    async reserve(duration) {
      const updated = await ledger.reserve(record.start, duration, end, () => active);
      if (!active || !updated) return false;
      left = updated.left;
      return true;
    },
    translate(buffer, language, signal, onText) {
      if (!active || !token || signal.aborted || Date.now() >= end) throw Error();
      return translateRecording(buffer, language, token, signal, onText);
    },
  };
}
// Send only the selected recording to OpenAI. No microphone or Live room tracks.
async function translateRecording(buffer, language, grant, signal, onText) {
  if (!/^ek_[A-Za-z0-9._-]{6,2045}$/.test(grant) || !buffer || buffer.duration > 90 || signal.aborted)
    throw Error();
  const Audio = window.AudioContext || window.webkitAudioContext;
  const context = new Audio();
  const cancel = new AbortController();
  const abort = () => cancel.abort();
  signal.addEventListener("abort", abort, { once: true });
  const timeout = setTimeout(abort, Math.ceil(buffer.duration * 1000) + 25000);
  let peer, events, output, source, tail, drain;
  try {
    await context.resume();
    if (cancel.signal.aborted) throw Error();
    output = context.createMediaStreamDestination();
    source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(output);
    peer = new RTCPeerConnection({ iceServers: [] });
    peer.addTrack(output.stream.getAudioTracks()[0], output.stream);
    events = peer.createDataChannel("oai-events");
    return await new Promise((resolve, reject) => {
      let text = "",
        started = false,
        ended = false,
        done = false;
      function finish(ok) {
        if (done) return;
        done = true;
        if (ok && text.trim()) resolve(text.trim());
        else reject(Error("Translation ended"));
      }
      const fail = () => finish(false);
      cancel.signal.addEventListener("abort", fail, { once: true });
      peer.onconnectionstatechange = () => {
        if (["closed", "failed", "disconnected"].includes(peer.connectionState)) fail();
      };
      events.onerror = events.onclose = fail;
      events.onopen = () => {
        if (done) return;
        try {
          events.send(
            JSON.stringify({ type: "session.update", session: { audio: { output: { language } } } }),
          );
        } catch {
          fail();
        }
      };
      events.onmessage = ({ data }) => {
        if (done) return;
        try {
          const message = JSON.parse(data);
          if (message.type === "session.updated" && !started) {
            started = true;
            source.start();
          } else if (
            message.type === "session.output_transcript.delta" &&
            typeof message.delta === "string"
          ) {
            text += message.delta;
            if (text.length > 12000) return fail();
            onText(text);
          } else if (message.type === "session.closed") finish(ended);
          else if (message.type === "error" || message.type === "session.error") fail();
        } catch {
          fail();
        }
      };
      source.onended = () => {
        if (done) return;
        ended = true;
        // Allow the last samples to reach the peer before requesting the final transcript.
        tail = setTimeout(() => {
          if (done) return;
          try {
            events.send(JSON.stringify({ type: "session.close" }));
            drain = setTimeout(() => finish(true), 5500);
          } catch {
            fail();
          }
        }, 400);
      };
      async function connectAudio() {
        const offer = await peer.createOffer();
        await peer.setLocalDescription(offer);
        if (cancel.signal.aborted || done) return;
        const request = fetch("https://api.openai.com/v1/realtime/translations/calls", {
          method: "POST",
          cache: "no-store",
          credentials: "omit",
          referrerPolicy: "no-referrer",
          redirect: "error",
          headers: { Authorization: "Bearer " + grant, "Content-Type": "application/sdp" },
          body: offer.sdp,
          signal: cancel.signal,
        });
        grant = "";
        const response = await request;
        if (!response.ok || done) throw Error();
        const sdp = await response.text();
        if (done || cancel.signal.aborted) return;
        await peer.setRemoteDescription({ type: "answer", sdp });
      }
      connectAudio().catch(fail);
    });
  } finally {
    grant = "";
    signal.removeEventListener("abort", abort);
    cancel.abort();
    clearTimeout(timeout);
    clearTimeout(tail);
    clearTimeout(drain);
    if (source) {
      source.onended = null;
      try {
        source.stop();
      } catch {}
      source.disconnect();
    }
    output?.stream.getTracks().forEach((track) => track.stop());
    events?.close();
    peer?.close();
    context.close().catch(() => {});
  }
}
