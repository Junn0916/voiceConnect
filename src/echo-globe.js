// Orthographic projection of Natural Earth 1:50m, world-atlas 2.0.2.
// Project both the terrain and country lights with the same rotating axes.
function echoGlobe(dialog, tap, pause, tick) {
  const stage = $(".we-stage", dialog),
    canvas = $(".we-globe", stage),
    orb = $(".we-orb", stage);
  const orbit = $(".we-words", stage),
    bubble = $(".we-note", stage),
    context = canvas.getContext("2d");
  const less = reduce,
    land = atob("__EARTH__"),
    pi = PI,
    tau = TAU,
    rad = pi / 180,
    soft = E;
  const wrap = (x) => Math.atan2(sin(x), cos(x));
  const opts = { size: 100, ripple: 115, depth: 100, speed: 100 };
  let seed = 91302;
  function rand() {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    return (seed >>> 0) / 4294967296;
  }
  const sphere = (x, y) => [cos(y) * sin(x), sin(y), cos(y) * cos(x)];
  const terrain = [],
    air = [],
    sea = [];
  for (let i = 0; i < 98800; i++) {
    const y = Math.asin(1 - (2 * (i + 0.5)) / 98800),
      x = ((i * 2.399963229728653) % tau) - pi;
    const k = Math.floor((y / rad + 90) * 4) * 1440 + Math.floor((x / rad + 180) * 4);
    const solid = (land.charCodeAt(k >> 3) & (1 << (k & 7))) !== 0;
    if (!solid && i % 15) continue;
    const p = sphere(x + (0.5 - rand()) * 0.005, y + (0.5 - rand()) * 0.004);
    (solid ? terrain : sea).push(...p, rand(), rand());
  }
  for (let i = 0; i < 1850; i++) {
    const theta = rand() * tau,
      distance = 1.01 + Math.pow(rand(), 3) * 0.34;
    air.push([theta, distance, rand(), rand()]);
  }

  let width, height, cx, cy, radius, dpr, box, baseRadius;
  let index = -1,
    spin = 1.08,
    tilt = 0.27,
    lastStop = -1,
    phase = "idle",
    turnTime = 0,
    elapsed = 0,
    travel = 0;
  let cosA,
    sinA,
    cosB,
    sinB,
    force = 0,
    lastFrame = 0,
    anim = 0,
    drag = null,
    coast = 0,
    drift = 0,
    finale = 0;
  let coords = [],
    visited = [],
    dashes = [],
    from,
    to,
    low,
    high,
    arrival = null,
    clock = 0;
  const lights = new Map(),
    isPlaying = () => phase === "speech" || phase === "turn";
  function setPoints(rows) {
    coords = rows.map((row) => {
      const p = centers[row.country];
      return p ? sphere(p[0] * rad, p[1] * rad) : [0, 0, 0];
    });
    // Overlapping voices from one country share a marker. Tapping it cycles through them.
    visited = [...new Map(rows.map((r, i) => [r.country, i])).values()];
    schedule();
  }
  function waitAt(i, row) {
    halt();
    lastStop = index;
    index = i;
    orbit.classList.remove("orbiting");
    const point = centers[row.country];
    const delta = point ? wrap(point[0] * rad - spin) : 0;
    from = spin;
    low = tilt;
    const near = abs(delta) < 0.43 && (!point || abs(point[1] * rad - tilt) < 0.4);
    to = near ? from : spin + delta - Math.sign(delta) * min(13 * rad, abs(delta) * 0.26);
    high = near ? low : (point[1] - 6) * rad;
    turnTime = less.matches
      ? 0
      : near
        ? 0.32
        : clamp(0.42 + 0.7 * Math.hypot(to - from, high - low), 0.62, 2.45);
    phase = "turn";
    elapsed = coast = drift = lastFrame = 0;
    schedule();
    return new Promise((resolve) => {
      arrival = resolve;
    });
  }
  function halt() {
    arrival?.(false);
    arrival = null;
    phase = "hold";
    travel = force = 0;
    schedule();
  }
  function end(levels, labels) {
    phase = "ended";
    coast = drift = finale = 0;
    orbit.replaceChildren();
    labels.slice(0, 8).forEach((text, j) => {
      const a = (j * tau) / min(labels.length, 8) - pi / 2;
      const word = el(orbit, "span", "", text);
      word.style.left = 50 + 50 * cos(a) + "%";
      word.style.top = 50 + 50 * sin(a) + "%";
      word.style.setProperty("--enter", 0.4 + j * 0.11 + "s");
    });
    dashes = Array.from({ length: 100 }, (_, j) => {
      const part = levels.slice(
        floor((j * levels.length) / 100),
        max(1, floor(((j + 1) * levels.length) / 100)),
      );
      return { phase: (j * tau) / 100, amp: part.reduce((s, x) => s + x, 0) / max(1, part.length) };
    });
    orbit.classList.add("orbiting");
    schedule();
  }
  function updateScene(dt) {
    clock += dt;
    if (phase === "ended" || phase === "idle") {
      if (!drag && !less.matches) {
        drift += dt;
        const decay = exp(-5.8 * dt);
        spin += (coast * (1 - decay)) / 5.8 + ((soft((drift - 1.6) / 1.6) * tau) / 88) * dt;
        coast *= decay;
      }
    }
    if (phase === "ended") finale = less.matches ? 3 : min(3, finale + dt);
    else finale = less.matches ? 0 : max(0, finale - 3 * dt);
    if (!drag) elapsed += dt;
    const u = turnTime ? clamp(elapsed / turnTime) : 1;
    if (phase === "turn" && !drag) {
      travel = sin(u * pi) ** 2 * clamp(abs(to - from) / 1.5);
      const ease = (1 - cos(pi * u)) * 0.5;
      spin = from + (to - from) * ease;
      tilt = low + (high - low) * ease + 0.023 * travel;
      if (u === 1) {
        phase = "loading";
        arrival?.(true);
        arrival = null;
      }
    }
    const active = phase === "speech";
    force += ((active ? tick() : 0) - force) * 0.45;
    radius =
      baseRadius *
      (1 - (0.195 + 0.08 * soft((405 - width) / 90)) * soft(finale / 1.45)) *
      (1 - 0.049 * travel + 0.003 * force);
    orb.style.left = cx + "px";
    orb.style.top = cy + "px";
    orb.style.width = orb.style.height = baseRadius * 2 + 16 + "px";
    const reveal =
      bubble.hidden || phase === "loading"
        ? 0
        : phase === "turn"
          ? 1 - soft(u / 0.72)
          : active
            ? soft(elapsed / 0.25)
            : 1;
    return { t: clock, active, reveal, pin: phase === "turn" ? soft((u - 0.48) / 0.52) : 1 };
  }
  const project = (p) => {
    const a = p[0] * cosA - p[2] * sinA,
      b = p[0] * sinA + p[2] * cosA;
    return [cx + a * radius, cy - (p[1] * cosB - b * sinB) * radius, b * cosB + p[1] * sinB];
  };
  function frame(now) {
    anim = 0;
    if (!root.isConnected || !width || !dialog.open || document.hidden) return;
    if (
      !drag &&
      lastFrame &&
      ((phase === "speech" && now - lastFrame < 24) ||
        ((phase === "ended" || phase === "idle") && now - lastFrame < 31))
    ) {
      schedule();
      return;
    }
    const dt = lastFrame ? clamp((now - lastFrame) * 0.001, 0, 0.09) : 0;
    lastFrame = now;
    const state = updateScene(dt);
    const age = state.t,
      active = state.active;
    const end = finale > 0.02;
    const finish = soft(finale / 1.6);
    const pulse = less.matches ? 0 : (force * opts.ripple) / 100;
    cosA = cos(spin);
    sinA = sin(spin);
    cosB = cos(tilt);
    sinB = sin(tilt);
    const ctx = context,
      R = radius * (1 + 0.004 * pulse);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const arc = (x, y, r, color, stroke = 0) => {
      ctx.beginPath();
      ctx.arc(x, y, max(0.1, r), 0, tau);
      if (stroke) {
        ctx.strokeStyle = color;
        ctx.lineWidth = stroke;
        ctx.stroke();
      } else {
        ctx.fillStyle = color;
        ctx.fill();
      }
    };
    const glow = (x, y, r, c) => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, c);
      g.addColorStop(1, "rgba(108,169,255,0)");
      arc(x, y, r, g);
    };
    glow(cx + 0.15 * R, cy - 0.12 * R, 1.4 * R, "rgba(139,190,255,.19)");
    const g = ctx.createRadialGradient(cx - 0.23 * R, cy - 0.24 * R, 0.08 * R, cx, cy, R);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.69, "#f1f8ff");
    g.addColorStop(0.92, "#e4efff");
    g.addColorStop(1, "#c8e1ff");
    arc(cx, cy, R, g);
    arc(cx, cy, R + 0.5, "#bad7fb", 0.8);
    for (const item of air) {
      const [a, d, z, s] = item;
      const distance = R * (d + (0.006 + pulse * 0.085 + travel * 0.08) * z + finish * 0.013);
      const shift = less.matches ? 0 : 0.042 * sin(age * 1.9 + 4 * s) + 0.07 * spin + travel * 0.06 * z;
      ctx.globalAlpha = (0.12 + 0.48 * s) * clamp((1.32 - d) * 4);
      ctx.fillStyle = "#5698e7";
      ctx.fillRect(
        cx + distance * cos(a + shift),
        cy + distance * sin(a + shift),
        1.2 * z + 0.3,
        1.2 * z + 0.3,
      );
    }
    ctx.globalAlpha = 1;
    const spot = coords[index] || [0, 0, 0];
    const draw = (s, ground) => {
      ctx.fillStyle = ground ? "#185ebd" : "#699dda";
      for (let i = 0; i < s.length; i += 5) {
        const x = s[i],
          y = s[i + 1],
          z = s[i + 2],
          b = x * sinA + z * cosA;
        const p = b * cosB + y * sinB;
        if (p < -0.002) continue;
        const u = x * cosA - z * sinA,
          w = y * cosB - b * sinB;
        const strength = s[i + 3],
          f = s[i + 4];
        const diff = 1 - (spot[0] * x + spot[1] * y + spot[2] * z);
        const ripple = diff < 0.17 ? pulse * (1 - diff / 0.17) * 0.029 * strength : 0;
        const size = ground ? (R / 185) * (0.81 + strength * 1.25) * (0.6 + 0.5 * p) : 0.82;
        const rr = R * (1 + ripple + ((f - 0.5) * 0.004 * opts.depth) / 100);
        ctx.globalAlpha = ground
          ? clamp((0.33 + 0.55 * f) * (0.73 + 0.24 * p - 0.25 * u + 0.12 * w) + ripple * 9)
          : 0.25;
        ctx.fillRect(cx + u * rr - size / 2, cy - w * rr - size / 2, size, size);
      }
    };
    draw(sea, false);
    draw(terrain, true);
    ctx.globalAlpha = 1;
    const pin = project(spot);
    // Each illuminated route follows a great circle between two country markers.
    if (lastStop >= 0 && lastStop !== index && coords[lastStop]?.some(Boolean) && spot.some(Boolean)) {
      const route = (a, b, intensity, part) => {
        const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
          length = Math.acos(clamp(dot, -1, 1));
        if (length < 0.01) return;
        ctx.beginPath();
        let open = false;
        for (let j = 0; j <= 64; j++) {
          const f = (j / 64) * part;
          const d = sin((1 - f) * length) / sin(length),
            e = sin(f * length) / sin(length);
          const q = project([a[0] * d + b[0] * e, a[1] * d + b[1] * e, a[2] * d + b[2] * e]);
          if (q[2] < 0) {
            open = false;
            continue;
          }
          const lift = 1 + sin(f * pi) * 0.11;
          const x = cx + (q[0] - cx) * lift,
            y = cy + (q[1] - cy) * lift;
          if (open) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
          open = true;
        }
        ctx.strokeStyle = "rgba(251,254,255," + intensity + ")";
        ctx.lineWidth = 1.9;
        ctx.stroke();
        ctx.strokeStyle = "rgba(29,106,228," + intensity * 0.85 + ")";
        ctx.lineWidth = 0.8;
        ctx.stroke();
      };
      const cut = phase === "turn" && turnTime ? soft(elapsed / turnTime) : 1;
      route(coords[lastStop], coords[index], 0.87, cut);
    }
    lights.clear();
    for (const i of new Set([...visited, index])) {
      if (!coords[i]) continue;
      const [x, y, z] = project(coords[i]);
      if (z <= 0) continue;
      const chosen = i === index;
      lights.set(i, [x, y]);
      const strength = chosen ? pulse : finish * 0.33;
      const ring = chosen ? (less.matches ? 0 : (age * 0.75) % 1) : 0;
      ctx.globalAlpha = chosen ? state.pin : 0.83;
      glow(x, y, 21 + 15 * strength, "rgba(45,124,255,.56)");
      if (chosen) {
        arc(x, y, 10 + 26 * ring + strength * 8, "rgba(31,112,233," + (1 - ring) * 0.58 + ")", 1.1);
        arc(x, y, 12 + strength * 17, "rgba(33,104,247,.15)");
      }
      arc(x, y, chosen ? 8 + 2 * strength : 4.7, "#fff");
      arc(x, y, chosen ? 5.25 + 2 * strength : 3.35, chosen ? "#1267fc" : "#478ef7");
      ctx.globalAlpha = 1;
    }
    if (end) {
      for (const { phase, amp } of dashes) {
        const d = 1.092 + 0.012 * sin(phase * 5);
        const t = soft((finale - 0.12 - phase * 0.145) / 0.54);
        if (t <= 0) continue;
        const a = phase - pi / 2,
          b = R * (d + (less.matches ? 0 : 0.003 * sin(4 * age + a)));
        ctx.beginPath();
        ctx.moveTo(cx + b * cos(a), cy + b * sin(a));
        const l = b + (2 + amp * 11 + pulse * 9) * t;
        ctx.lineTo(cx + l * cos(a), cy + l * sin(a));
        ctx.strokeStyle = "rgba(41,116,227," + (0.38 + 0.56 * amp) * t + ")";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
    const visible = state.reveal * soft(pin[2] / 0.16) * (phase === "turn" ? 0 : 1);
    bubble.style.opacity = String(state.reveal);
    bubble.style.transform = "translateY(" + (1 - state.reveal) * 4 + "px)";
    if (visible > 0) {
      const [px, py] = pin,
        x = box.x + box.width * 0.7,
        y = box.y;
      ctx.globalAlpha = visible;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.bezierCurveTo(px + (x - px) * 0.65, py + (y - py) * 0.28, x, y - (y - py) * 0.3, x, y);
      ctx.strokeStyle = "rgba(61,125,218,.54)";
      ctx.lineWidth = 1.25;
      ctx.stroke();
      arc(px, py, 3.2, "#175fdc");
      ctx.globalAlpha = 1;
    }
    if (
      isPlaying() ||
      force > 0.008 ||
      ((phase === "ended" || phase === "idle") &&
        ((!less.matches && !drag) || (phase === "ended" && finale < 3)))
    )
      schedule();
  }
  function schedule() {
    if (!anim) anim = requestAnimationFrame(frame);
  }
  function layout() {
    const b = stage.getBoundingClientRect();
    width = b.width;
    height = b.height;
    if (!width) return;
    dpr = min(2.3, max(1.25, devicePixelRatio || 1));
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    box = {
      x: bubble.offsetLeft,
      y: bubble.offsetTop,
      width: bubble.offsetWidth,
      height: bubble.offsetHeight,
    };
    cy = stage.querySelector(".we-space").offsetHeight / 2;
    cx = width / 2;
    const orbitRadius = min(cy - 16, cx - 39);
    baseRadius = (min(cy * 0.757, cx * 0.725, orbitRadius * 0.928) * opts.size) / 100;
    orbit.style.left = cx + "px";
    orbit.style.top = cy + "px";
    orbit.style.width = orbit.style.height = 2 * orbitRadius + "px";
    schedule();
  }

  // Only keyboard and assistive activation use click. Pointer taps are resolved on release.
  orb.onclick = (e) => {
    if (e.detail === 0 && !e.pointerType && !drag) tap();
  };
  orb.onkeydown = (e) => {
    if (e.key === " " && isPlaying()) {
      e.preventDefault();
      pause();
    }
    if (!["idle", "ended"].includes(phase) || drag) return;
    const step = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!step) return;
    e.preventDefault();
    spin += step[0] * 0.18;
    tilt = clamp(tilt + step[1] * 0.15, -1.45, 1.45);
    coast = drift = 0;
    schedule();
  };
  orb.addEventListener(
    "wheel",
    (e) => {
      if (phase !== "ended" || drag || e.ctrlKey || abs(e.deltaX) <= abs(e.deltaY)) return;
      e.preventDefault();
      spin += clamp((e.deltaX * (e.deltaMode === 1 ? 16 : 1)) / radius, -0.35, 0.35);
      coast = drift = 0;
      schedule();
    },
    { passive: false },
  );
  orb.onpointerdown = (e) => {
    if (drag || !e.isPrimary || e.button !== 0) return;
    coast = drift = 0;
    drag = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      a: spin,
      b: tilt,
      r: radius,
      manual: false,
      stamp: e.timeStamp,
      speed: 0,
    };
    orb.setPointerCapture(e.pointerId);
  };
  function moveGlobe(e) {
    if (!drag || drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (!drag.manual && Math.hypot(dx, dy) < (e.pointerType === "touch" ? 6 : 4)) return;
    if (!drag.manual) {
      if (isPlaying() || phase === "loading") pause();
      drag.manual = true;
    }
    const a = drag.a - dx / drag.r,
      b = clamp(drag.b + dy / drag.r, -1.45, 1.45);
    if (spin === a && tilt === b) return;
    const seconds = max(0.008, (e.timeStamp - drag.stamp) * 0.001);
    drag.speed = 0.36 * drag.speed + 0.64 * clamp((a - spin) / seconds, -2.4, 2.4);
    drag.stamp = e.timeStamp;
    spin = a;
    tilt = b;
    schedule();
  }
  orb.onpointermove = moveGlobe;
  orb.onpointercancel = orb.onlostpointercapture = (e) => {
    if (drag?.id !== e.pointerId) return;
    drag = null;
    coast = 0;
    schedule();
  };
  orb.onpointerup = (e) => {
    if (drag?.id !== e.pointerId) return;
    moveGlobe(e);
    const gesture = drag;
    drag = null;
    if (gesture.manual) {
      if (phase === "ended" && !less.matches && e.timeStamp - gesture.stamp < 70) coast = gesture.speed;
      schedule();
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left,
      py = e.clientY - rect.top;
    let hit = -1,
      distance = e.pointerType === "touch" ? 22 : 13;
    for (const [i, [x, y]] of lights) {
      const d = Math.hypot(px - x, py - y);
      if (d < distance) {
        hit = i;
        distance = d;
      }
    }
    if (hit >= 0 || Math.hypot(px - cx, py - cy) <= radius + 5) tap(hit);
    else schedule();
  };

  new ResizeObserver(layout).observe(stage);
  less.addEventListener("change", schedule);
  return {
    layout,
    setPoints,
    waitAt,
    halt,
    end,
    schedule,
    start() {
      phase = "speech";
      elapsed = 0;
      schedule();
    },
    reset() {
      halt();
      coords = [];
      visited = [];
      lights.clear();
      index = lastStop = -1;
      phase = "idle";
      spin = 1.08;
      tilt = 0.27;
      drag = null;
      clock = drift = coast = lastFrame = finale = 0;
      orbit.replaceChildren();
      orbit.classList.remove("orbiting");
      layout();
    },
    dragging: () => !!drag,
  };
}
