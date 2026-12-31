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
function createUsageWindow({ storage, locks, now = Date.now }) {
  const name = "voiceconnect.audio-day.v1.personal";
  const exclusive = (callback) =>
    locks?.request ? locks.request(name, callback) : Promise.resolve().then(callback);
  function current() {
    const value = storage.getItem(name);
    if (!value) return null;
    const [start, hours, used, shared = 0] = JSON.parse(value);
    if (
      !Number.isSafeInteger(start) ||
      start < 0 ||
      start > now() ||
      !hourLimits.includes(hours) ||
      !Number.isSafeInteger(used) ||
      used < 0 ||
      used > hours * hourMs ||
      !Number.isSafeInteger(shared) ||
      shared < 0 ||
      // Keep previously saved three-hour reservations readable until their window closes.
      shared > Math.min(used, 3 * hourMs)
    )
      throw Error("invalid allowance");
    const until = start + dayMs;
    if (now() >= until) return null;
    return { start, until, hours, used, shared, maximum: hours * hourMs, left: hours * hourMs - used };
  }
  function save(start, hours, used, shared = 0) {
    storage.setItem(name, JSON.stringify([start, hours, used, shared]));
    return current();
  }
  function begin(hours, accept) {
    return exclusive(() => {
      if (!accept() || !hourLimits.includes(hours)) return null;
      const prior = current();
      if (prior) return prior.hours === hours && (prior.left > 0 || prior.shared > 0) ? prior : null;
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
      return save(start, record.hours, record.used + cost, record.shared);
    });
  }
  // The same cross-tab lock covers local translations and an entire pledge.
  // Hold the debit if a server response was lost. Do not spend it a second time.
  function pledge(start, amount, commit) {
    return exclusive(async () => {
      const r = current();
      if (
        !r ||
        r.start !== start ||
        r.shared ||
        ![600000, 1800000, 3600000, 7200000].includes(amount) ||
        amount > r.left ||
        now() >= r.until
      )
        throw Error("limit");
      save(start, r.hours, r.used + amount, amount);
      try {
        return await commit(r);
      } catch (error) {
        if (error.rejected) save(start, r.hours, r.used);
        throw error;
      }
    });
  }
  function release(until, amount, spent) {
    return exclusive(() => {
      const r = current();
      if (
        r &&
        r.until === until &&
        amount === r.shared &&
        Number.isSafeInteger(spent) &&
        spent >= 0 &&
        spent <= amount
      )
        return save(r.start, r.hours, r.used - amount + spent, 0);
    });
  }
  return { current, begin, reserve, pledge, release, name };
}
