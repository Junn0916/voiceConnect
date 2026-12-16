// Calendar-independent 24-hour window. Only numbers reach disk, never a key,
// a token, a recording, an OpenAI account ID or a transcript.
const hourMs = 3600000,
  dayMs = 24 * hourMs;
const hourLimits = [1, 3, 6, 24];
function quotaTime(milliseconds) {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}
function createUsageWindow({ storage, locks, now = Date.now }, demo) {
  const name = "voiceconnect.audio-day.v1." + (demo ? "preview" : "personal");
  const exclusive = (callback) =>
    locks?.request ? locks.request(name, callback) : Promise.resolve().then(callback);
  function current() {
    const value = storage.getItem(name);
    if (!value) return null;
    const [start, hours, used] = JSON.parse(value);
    if (
      !Number.isSafeInteger(start) ||
      start < 0 ||
      start > now() ||
      !hourLimits.includes(hours) ||
      !Number.isSafeInteger(used) ||
      used < 0 ||
      used > hours * hourMs
    )
      throw Error("invalid allowance");
    const until = start + dayMs;
    if (now() >= until) return null;
    return { start, until, hours, used, maximum: hours * hourMs, left: hours * hourMs - used };
  }
  function save(start, hours, used) {
    storage.setItem(name, JSON.stringify([start, hours, used]));
    return current();
  }
  function begin(hours, accept) {
    return exclusive(() => {
      if (!accept() || !hourLimits.includes(hours)) return null;
      const prior = current();
      if (prior) return prior.hours === hours && prior.left > 0 ? prior : null;
      return save(now(), hours, 0);
    });
  }
  function reserve(start, duration, deadline, accept) {
    return exclusive(() => {
      const record = current();
      const cost = Math.ceil(duration * 1000);
      if (
        !accept() ||
        !record ||
        record.start !== start ||
        !Number.isSafeInteger(cost) ||
        cost < 1 ||
        cost > 90000 ||
        cost > record.left ||
        now() + cost > Math.min(deadline, record.until)
      )
        return null;
      return save(start, record.hours, record.used + cost);
    });
  }
  return { current, begin, reserve, name };
}
