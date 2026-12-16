// Both WebRTC tracks are sampled in parallel. A turn belongs to a track for its lifetime.
// No voiceprints, transcription or mixed-track speaker guessing.
function createTurnTracker({ begin, chunk, finish }) {
  const speakers = new Map();
  let last = null;
  const blockMs = 20;
  function end(state) {
    if (state.open !== null) finish(state.open);
    state.open = null;
    state.head = [];
    state.quiet = 0;
    state.hits = 0;
  }
  function push(owner, pcm, at) {
    if (!speakers.has(owner)) speakers.set(owner, { open: null, head: [], quiet: 0, hits: 0, floor: 0.002 });
    const s = speakers.get(owner);
    let sum = 0;
    for (const x of pcm) sum += x * x;
    const rms = Math.sqrt(sum / pcm.length);
    const isTalking = rms > Math.max(s.open === null ? 0.009 : 0.006, Math.min(0.034, s.floor * 3.1));
    if (!isTalking) s.floor = s.floor * 0.97 + rms * 0.03;
    // If a speaker yields the floor briefly and resumes during the other turn,
    // make a new bubble instead of appending to the earlier message.
    if (isTalking && s.open !== null && s.open !== last && s.quiet >= 120) end(s);
    if (s.open === null) {
      s.head.push({ pcm, rms });
      if (s.head.length > 8) s.head.shift();
      s.hits = isTalking ? s.hits + 1 : 0;
      if (s.hits < 2) return;
      s.open = begin(owner, at - blockMs);
      last = s.open;
      for (const frame of s.head) chunk(s.open, frame.pcm, frame.rms);
      s.head = [];
    } else {
      s.quiet = isTalking ? 0 : s.quiet + blockMs;
      chunk(s.open, pcm, rms);
      if (s.quiet >= 460) end(s);
    }
  }
  function close(owner) {
    if (owner === undefined) {
      for (const state of speakers.values()) end(state);
      speakers.clear();
      last = null;
    } else if (speakers.has(owner)) {
      end(speakers.get(owner));
      speakers.delete(owner);
    }
  }
  return { push, close };
}
