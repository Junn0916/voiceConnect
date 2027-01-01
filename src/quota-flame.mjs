// Count each live pledge once, whether or not its World Echoes room is open.
// A refresh, debit or local deadline can change the gauge but cannot add fuel.
export function createSharedQuota() {
  let seen = null;
  return (shares, now = Date.now()) => {
    const unique = new Map(shares.map(s => [s.id, s]));
    let left = 0, maximum = 0, fueled = false;
    for (const [id, s] of unique) {
      const until = Math.min(Date.parse(s.authorized_until), Date.parse(s.ends_at));
      if (!id || s.stopped || !(until > now) || !Number.isSafeInteger(s.allowance) ||
          !Number.isSafeInteger(s.spent) || s.spent < 0 || s.spent >= s.allowance) continue;
      maximum += s.allowance;
      left += s.allowance - s.spent;
      if (seen && !seen.has(id)) fueled = true;
    }
    seen = new Set(unique.keys());
    return { left, maximum, fueled };
  };
}

// Blue data points advect upward along a bending column. Small filaments
// peel off at the edges and the hottest core remains visible at zero.
export function createQuotaFlame(canvas, reduced) {
  const ctx = canvas.getContext("2d");
  const { sin, cos, exp, sqrt, PI } = Math;
  const tau = 2 * PI;
  const colors = ["#0a459d", "#105ccc", "#247dff", "#4698ff", "#80bcff", "#afd9ff"];
  let seed = 8273;
  function random() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  const motes = Array.from({length: 940}, (_, i) => ({
    phase: random(), speed: 0.45 + 0.8 * random(), angle: tau * random(),
    radial: sqrt(random()), size: 0.42 + random() * 0.83,
    branch: i % 11 === 0 ? -1 : i % 7 === 0 ? 1 : 0,
    spark: i % 17 === 0, digit: i % 37 === 0, tone: Math.floor(random() * 4),
  }));
  let strength = 0, enabled = false, inView = false, raf = 0, previous = -100;
  let burst = -10000, queued = false;
  function paint(ms) {
    const t = reduced.matches ? 0.45 : ms / 1000;
    const age = (ms - burst) / 1000;
    const flare = reduced.matches ? 0 : (1 - exp(-age * 20)) * exp(-age * 2.28) * 1.48;
    const power = sqrt(strength);
    const height = (16 + 25 * power + 19 * flare) * (1 + 0.046 * sin(t * 4.5) + 0.024 * sin(t * 8.4));
    const width = 6.6 + 7.1 * power + 8 * flare;
    const count = Math.min(motes.length, Math.floor(190 + 456 * power + flare * 310));
    ctx.setTransform(3, 0, 0, 3, 0, 0);
    ctx.clearRect(0, 0, 64, 68);
    const base = 51 + 4 * power;
    // Keep the light falloff inside the canvas even at the peak of the burst.
    const halo = Math.min(30, width * 1.85);
    ctx.save();
    ctx.translate(32, base - 10);
    ctx.scale(1, Math.min(1, (77 - base) / halo));
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, halo);
    glow.addColorStop(0, "rgba(66,151,255,0.32)");
    glow.addColorStop(1, "rgba(67,147,255,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(-halo, -halo, 2 * halo, 2 * halo);
    ctx.restore();
    ctx.font = "6px ui-monospace, monospace";
    for (let i = 0; i < count; i++) {
      const p = motes[i];
      const u = (p.phase + t * p.speed * 0.81) % 1;
      const a = p.angle + u * 2.5 + t * 0.73;
      const f = u * (p.spark ? 1.3 : p.branch ? 0.7 : 1);
      const radius = width * (0.35 + 0.85 * sin(PI * Math.pow(u,0.64))) * (1-u*0.89);
      const bend = (sin(7.5*u-t*3.6) + 0.46*sin(14*u-t*6.4)) * u * width * 0.43;
      const spread = p.spark ? (1.46 + flare*1.6) : 1;
      const x = 32 + bend + cos(a) * radius * p.radial * spread +
        p.branch * width * (0.98 * sin(PI * 0.74 * u) + 0.15*sin(u*10+t*4));
      const y = base - height * f + sin(a) * radius * 0.34 - (p.spark ? flare * u * 11 : 0);
      const size = p.size * (1 - u * 0.38);
      const feather = Math.max(0, Math.min(1, y / 7, (31 - Math.abs(x - 32)) / 6));
      ctx.globalAlpha = feather * (0.48 + 0.44 * (1-u)) * (p.spark ? 0.74 : 1);
      ctx.fillStyle = colors[Math.min(5, p.tone + (u>0.6 ? 1 : 0) + (p.radial<0.38 ? 2 : 0))];
      if (p.digit && (p.spark || p.radial > 0.75)) ctx.fillText(i%2 ? "1" : "0", x, y);
      else ctx.fillRect(x, y, size, size * (p.spark ? 1.65 + 2.1 * flare : 1.08));
    }
    // The first spray follows short ballistic arcs out of the core.
    if (!reduced.matches && age < 0.85) {
      for (const p of motes.slice(0, 52)) {
        const u = age - 0.09 * p.phase;
        if (u < 0) continue;
        const x = 32 + u * 87 * cos(p.angle) * p.radial;
        const y = base - (105 + p.speed * 86) * u + 195 * u * u;
        ctx.globalAlpha = Math.max(0, Math.min(1-u*1.42, y/7, (31 - Math.abs(x-32))/6));
        ctx.fillStyle = colors[p.tone];
        ctx.fillRect(x, y, p.size, 2.4 * p.size);
      }
    }
    ctx.globalAlpha = 1;
  }
  function frame(ms) {
    raf = 0;
    if (!enabled || !inView || document.hidden) return;
    if (queued) { burst = ms; queued = false; }
    if (ms - previous >= 31 || reduced.matches) {
      paint(ms);
      previous = ms;
    }
    if (!reduced.matches) raf = requestAnimationFrame(frame);
  }
  function schedule() {
    if (!raf && enabled && inView && !document.hidden) raf = requestAnimationFrame(frame);
  }
  new IntersectionObserver(([entry]) => { inView = entry.isIntersecting; schedule(); }).observe(canvas);
  document.addEventListener("visibilitychange",schedule);
  reduced.addEventListener("change",schedule);
  return (visible, quota) => {
    enabled = visible;
    strength = quota?.maximum ? Math.min(1,quota.left/quota.maximum) : 0;
    if (quota?.fueled) queued = true;
    if (!strength) queued = false;
    schedule();
  };
}
