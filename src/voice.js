(() => {
  const root = document.getElementById("sonora-paper");
  const $ = (q, p = root) => p.querySelector(q),
    $$ = (q, p = root) => Array.from(p.querySelectorAll(q));
  const scene = $(".world"),
    sky = $(".sky"),
    deck = $(".deck"),
    landing = $(".start"),
    header = $(".panelHead"),
    aside = $(".aside"),
    pane = $(".thread"),
    body = $(".inside"),
    back = $(".topZone"),
    target = $(".orbTarget"),
    note = $(".endNote");
  const localMode = __LOCAL__;
  __FORUM_API__
  __CLOUD_LIVE__
  const forumConfig = __FORUM_CONFIG__;
  const connectedSite = localMode && ["http:", "https:"].includes(location.protocol) &&
    ["127.0.0.1", "localhost", "voice.lunapaper.app"].includes(location.hostname);
  const backend = connectedSite ? supabase.createClient(forumConfig.url, forumConfig.publishableKey, {
    auth: { detectSessionInUrl: false },
  }) : null;
  const forum = backend ? createForum(backend) : null;
  let publishing = false;
  const packs = __SAMPLES__,
    profiles = __STATS__,
    translations = __LINES__;
  const languages = __LANGS__,
    copy = __COPY__,
    langKeys = Object.keys(languages);
  const topicMeta = __META__;
  __PREFERENCES__;
  const storageKey = "voiceconnect.language.v2";
  let preference = "auto",
    refreshEditor = null;
  try {
    const choice = localMode
      ? localStorage.getItem(storageKey)
      : window.openai?.widgetState?.privateContent?.preference;
    if (langKeys.includes(choice)) preference = choice;
  } catch {}
  const preferredLanguages = () => [...(navigator.languages || []), navigator.language];
  let locale = listenerLocale(langKeys, preference, preferredLanguages());
  const msg = (id, count = "") => copy[id][langKeys.indexOf(locale)].replace("{n}", String(count));
  const lines = translations[locale],
    stats = { ...profiles };
  const age = (p) => {
    if (!p.createdAt) return p.mine ? msg("justNow") : msg("minutes", p.minutes);
    const elapsed = Date.now() - Date.parse(p.createdAt);
    if (elapsed < 60000) return msg("justNow");
    if (elapsed < 3600000) return msg("minutes", Math.floor(elapsed / 60000));
    return new Date(p.createdAt).toLocaleString(languages[locale].tag, { dateStyle: "short", timeStyle: "short" });
  };
  const { sin, cos, abs, sqrt, round, min, max, floor, exp, pow, PI } = Math,
    TAU = PI * 2;
  const clamp = (x, a = 0, b = 1) => max(a, min(b, x)),
    mix = (x, y, a) => x + (y - x) * a,
    E = (k) => ((k = clamp(k)), k * k * (3 - 2 * k)),
    Q = (t) => ((t = clamp(t)), t * t * t * (t * (6 * t - 15) + 10));
  const now = () => performance.now() * 0.001,
    reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const timeLabel = (n) =>
    floor(round(max(0, n)) / 60) + ":" + String(round(max(0, n)) % 60).padStart(2, "0");
  const shapes = {
    play: "M7 4.8Q7 3.3 8.4 4.1L20 11Q21.5 12 20 13L8.4 19.9Q7 20.7 7 19.2Z",
    pause: "M5 4h5v16H5zM14 4h5v16h-5z",
    reply: "m10 6-6 6 6 6M4 12h10q6 0 6 7",
    up: "m4 11 8-8 8 8h-5v9H9v-9z",
    down: "m4 13 8 8 8-8h-5V4H9v9z",
    chat: "M4.5 17.1A9.7 8.6 0 1 1 9 20l-5 1z",
    mic: "M9 5a3 3 0 1 1 6 0v7a3 3 0 0 1-6 0ZM5 11v1a7 7 0 0 0 14 0v-1M12 19v3",
    cc: "M5 5h14q3 0 3 3v8q0 3-3 3H5q-3 0-3-3V8q0-3 3-3ZM10 10a2.6 2.6 0 1 0 0 4m8-4a2.6 2.6 0 1 0 0 4",
    stop: "M5 5h14v14H5Z",
    cross: "m6 6 12 12M6 18 18 6",
    check: "M5 12l4.5 4.5L19 7",
    replay: "M3 4v6h6M3 10a9 9 0 1 1 1.8 8",
  };
  function icon(id) {
    const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"),
      p = document.createElementNS(s.namespaceURI, "path"),
      fill = ["play", "pause", "stop"].includes(id);
    s.setAttribute("viewBox", "0 0 24 24");
    s.setAttribute("aria-hidden", "true");
    s.append(p);
    p.setAttribute("d", shapes[id]);
    p.setAttribute("stroke-linejoin", "round");
    p.setAttribute("stroke-linecap", "round");
    p.setAttribute("stroke-width", fill ? 0 : 1.65);
    p.setAttribute("stroke", "currentColor");
    p.setAttribute("fill", fill ? "currentColor" : "none");
    return s;
  }
  function el(p, k, cls, str) {
    const n = document.createElement(k);
    n.className = cls || "";
    if (str !== undefined) n.textContent = str;
    p.append(n);
    return n;
  }
  function titleBtn(n, ic, text) {
    n.replaceChildren();
    if (ic) n.append(icon(ic));
    if (text) n.append(document.createTextNode(text));
  }
  function button(p, cls, ic, str, fn, label) {
    const n = el(p, "button", cls + " cursor-interaction");
    n.type = "button";
    if (label) n.setAttribute("aria-label", label);
    titleBtn(n, ic, str);
    if (fn) n.addEventListener("click", fn);
    return n;
  }
  function enter(n, dy = 9, delay = 0, speed = 380) {
    if (!reduce.matches)
      n.animate(
        [
          { transform: "translateY(" + dy + "px)", opacity: 0 },
          { transform: "none", opacity: 1 },
        ],
        { duration: speed, delay, easing: "cubic-bezier(.17,.74,.25,1)", fill: "backwards" },
      );
  }
  function pixels(cv, x, y, dpr = 2) {
    const W = Math.max(1, round(x * dpr)),
      H = Math.max(1, round(y * dpr));
    if (cv.width !== W || cv.height !== H) {
      cv.width = W;
      cv.height = H;
    }
    const ctx = cv.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, x, y);
    return ctx;
  }
  const allGroups = lines.map((a, i) => ({
    example: i,
    sub: a[0],
    title: a[1],
    board: topicMeta[i].board,
    audio: topicMeta[i].audio,
    posts: a.slice(2).map((txt, j) => ({
      txt,
      id: i + "-" + j,
      score: j
        ? Math.min([18, 9, 4, 2][j - 1] || 1, Math.floor(topicMeta[i].score * 0.5))
        : topicMeta[i].score,
      minutes: Math.max(1, topicMeta[i].minutes - j * 9),
      original: translations[topicMeta[i].audio][i][j + 2],
      owner: j === 0 || j === 2,
      vote: 0,
      parent: [-1, 0, 1, 2, 0][j],
      fold: false,
      caption: null,
    })),
  }));
  let activeBoard = null,
    groups = [];
  let group = 0,
    view = "home",
    flightStart = -20,
    flyFrom = 0,
    flat = 0,
    spin = -2.47,
    t = 0,
    ts = now(),
    raf = 0,
    until = ts + 75,
    w = 0,
    narrow = false,
    ww = 0,
    hh = 0,
    heroY = 0,
    px = 0,
    py = 0,
    tx = 0,
    ty = 0,
    cardNodes = [],
    hovered = -1,
    hoverY = 0,
    targetY = 0;
  // A search can open a non-featured thread without replacing the feed.
  let selectedTopic = null;
  const current = () => selectedTopic ?? groups[group],
    cfg = { pace: 1, dispersion: 1, turn: 1 };
  function pulse(s = 9) {
    until = max(until, now() + s);
    if (!raf && !document.hidden) raf = requestAnimationFrame(loop);
  }

  function wave(cv, id, progress = -1, small = false) {
    const width = small ? 54 : cv.clientWidth,
      height = small ? 15 : cv.clientHeight;
    if (!width || !height) return;
    const c = pixels(cv, width, height, 2),
      data = stats[id][1],
      n = floor(width / (small ? 2.64 : 3.33)),
      dx = width / n;
    c.lineCap = "round";
    c.lineWidth = small ? 1.3 : 1.55;
    for (let j = 0; j < n; j++) {
      const a = j / n,
        v = (data.charCodeAt(floor(a * data.length)) - 65) / 25,
        dh = max(0.15, (height - 3) * v * 0.47);
      c.strokeStyle = a < progress ? "#2667d6" : small ? "#7f8998" : progress >= 0 ? "#b9c3d1" : "#646e7c";
      c.beginPath();
      c.moveTo(dx * (j + 0.5), height * 0.5 - dh);
      c.lineTo(dx * (j + 0.5), height * 0.5 + dh);
      c.stroke();
    }
  }
  const accents = ["#5478c8", "#537a92", "#7889c5", "#5987b1", "#657485", "#688bc3", "#566e91", "#779aac"];
  let echoes = [],
    outer = 0.125;
  function makeEcho(parent, trackID, ix, k, badge = false) {
    const b = el(parent, "span", "echo");
    b.setAttribute("aria-hidden", "true");
    const track = el(b, "canvas"),
      c = pixels(track, 59, 42, 3),
      peaks = stats[trackID][1];
    c.lineCap = "round";
    c.lineWidth = 2.65;
    c.strokeStyle = accents[(ix + k * 2) % accents.length];
    for (let i = 0; i < 13; i++) {
      const f = i / 12;
      const a = (peaks.charCodeAt(floor(f * (peaks.length - 1))) - 65) / 25;
      const len = 0.4 + pow(sin(PI * f), 0.74) * (a * 0.83 + 0.17) * 18;
      c.beginPath();
      c.moveTo(3 + i * 4.36, 21 - len);
      c.lineTo(3 + i * 4.36, 21 + len);
      c.stroke();
    }
    if (badge && k % 3 !== 1) el(b, "i").append(icon(k % 2 ? "reply" : "chat"));
    return b;
  }
  function buildEchoes() {
    echoes = [];
    for (let k = 0; k < 12; k++) {
      const ix = (7 * k + 1) % groups.length;
      const g = groups[ix],
        j = g.posts.length > 1 ? 1 + (k % (g.posts.length - 1)) : 0;
      const b = makeEcho(deck, g.posts[j].id, ix, k, true);
      echoes.push({ el: b, index: ix });
    }
  }
  // Replies travel clockwise on a deeper tilted orbit. Each follows its parent into the feed.
  function haloOrbit(progress, collecting) {
    const total = narrow ? 9 : echoes.length;
    const speed = narrow ? 0.805 : 1;
    for (let k = 0; k < echoes.length; k++) {
      const { el: b, index } = echoes[k],
        theta = outer * speed + (TAU * k) / total;
      const q = mix(flyFrom, +collecting, Q((progress - 0.077 - index * 0.029) / 0.652));
      if (k >= total || q > 0.995) {
        b.hidden = true;
        continue;
      }
      b.hidden = false;
      const u = cos(theta),
        v = sin(theta),
        z = 0.83 * u + 0.49 * v;
      const scale = (narrow ? 0.66 : clamp(w / 970, 0.66, 1.1)) * (1 + 0.316 * z);
      const dist = narrow ? 0.508 : w < 760 ? 0.49 : 0.476;
      const x0 = w * (0.5 + dist * u - 0.048 * v) + px * (11 + 7 * z);
      const y0 = baseHeight * (0.477 + 0.635 * v - 0.108 * u) + py * (10 + 6 * z);
      const x = mix(x0, rowX + rowW - 79, q) - sin(q * PI) * v * w * 0.11;
      const y =
        mix(y0, listStart + rowH * 0.5 + (rowGap + rowH) * index, q) + sin(q * PI) * u * baseHeight * 0.16;
      const s = mix(scale, 0.12, q);
      const defocus = (0.4 + 1.12 * (0.48 + 0.52 * cos(3 * theta + 1.3))) * (1 - q);
      b.style.opacity = (0.52 + 0.27 * (1 + z) * 0.55) * (1 - E((q - 0.83) / 0.17));
      b.style.filter = "blur(" + max(0, defocus).toFixed(2) + "px)";
      b.style.zIndex = String(9 + round(4 * z));
      b.style.transform =
        "translate3d(" +
        (x - 44.5).toFixed(2) +
        "px," +
        (y - 44.5).toFixed(2) +
        "px,0) perspective(690px) rotateX(" +
        ((1 - q) * (29 - v * 9)).toFixed(1) +
        "deg) rotateY(" +
        ((1 - q) * (-18 + 13 * u)).toFixed(1) +
        "deg) skewX(" +
        ((1 - q) * (-12 + 10 * u)).toFixed(1) +
        "deg) scale(" +
        s.toFixed(3) +
        ")";
    }
  }
  function buildDeck() {
    deck.replaceChildren();
    cardNodes = groups.map((g, i) => {
      const item = button(
        deck,
        "paper",
        "",
        "",
        () => {
          if (view === "list") choose(i);
          else if (view === "home") gather();
        },
        g.sub + " · " + g.title,
      );
      item.disabled = view !== "list";
      const details = el(item, "span", "details");
      el(details, "span", "name", g.title);
      const mini = el(details, "span", "mini");
      el(mini, "span", "kind", g.sub);
      el(mini, "i", "stitch");
      const diagram = el(mini, "canvas", "pwave");
      diagram.setAttribute("aria-hidden", "true");
      wave(diagram, g.posts[0].id, -1, true);
      el(mini, "span", "length", timeLabel(stats[g.posts[0].id][0]));
      const far = el(details, "span", "far");
      item.addEventListener("pointerenter", () => {
        if (view === "list" && flat > 0.95) {
          hovered = i;
          targetY =
            item.getBoundingClientRect().top + item.clientHeight / 2 - scene.getBoundingClientRect().top;
          pulse(3);
        }
      });
      item.addEventListener("pointerleave", () => {
        if (hovered === i) {
          hovered = -1;
          pulse(3);
        }
      });
      return { item, far, details, diagram };
    });
    if (activeBoard === null) buildEchoes();
    else echoes = [];
    setDeckDetails();
  }
  function setDeckDetails() {
    cardNodes.forEach(({ far }, i) => {
      const a = groups[i],
        post = a.posts[0];
      far.replaceChildren();
      const score = el(far, "span", "spark");
      score.append(icon("up"), document.createTextNode(post.score + post.vote));
      const count = el(far, "span", "spark");
      count.append(icon("chat"), document.createTextNode(a.posts.length - 1));
      el(far, "span", "dotPlay").append(icon("play"));
    });
  }
  let listStart = 0,
    rowW = 0,
    rowGap = 0,
    rowX = 0,
    rowH = 0,
    baseHeight = 0,
    flightDuration = 2.06,
    listH = 0,
    expand = 0;
  function measure() {
    w = scene.clientWidth;
    if (!w) return;
    narrow = w <= 595;
    const stageHeight = narrow ? clamp(1.4 * w, 575, 650) : clamp(w * 0.7, 650, 820);
    baseHeight = localMode
      ? clamp(
          window.innerHeight - $(".navigation").offsetHeight,
          narrow ? 575 : 610,
          Math.max(stageHeight, w < 750 ? 820 : 980),
        )
      : stageHeight;
    if (privateLive.active() && localMode)
      baseHeight = Math.max(478, window.innerHeight - $(".navigation").offsetHeight);
    rowW = narrow ? w * 0.902 : min(w * (w < 755 ? 0.519 : 0.493), 510);
    rowH = narrow ? 69 : clamp(0.067 * w, 68, 74);
    rowGap = narrow ? 8 : clamp(0.01 * w, 8, 12);
    rowX = narrow ? (w - rowW) / 2 : w - rowW - w * (w < 755 ? 0.044 : 0.067);
    listH = groups.length * (rowH + rowGap) - rowGap;
    // Keep the input at the same position as results change.
    const toolbarHeight = 110;
    const toolbarTop = narrow
      ? 347 + (personalBudget.hidden ? 0 : 43)
      : max(18, (baseHeight - min(8, groups.length) * (rowH + rowGap) + rowGap - toolbarHeight) / 2);
    listStart = toolbarTop + toolbarHeight;
    header.style.cssText = "top:" + toolbarTop + "px;width:" + rowW + "px;left:" + rowX + "px";
    header.style.setProperty("--results-height", clamp(baseHeight - listStart - 35, 255, 462) + "px");
    sky.style.height = baseHeight + "px";
    ww = narrow ? 166 : clamp(w * 0.203, 174, 206);
    hh = narrow ? 78 : clamp(w * 0.079, 73, 81);
    refreshBoardGeometry();
    budgetLayout();
    privateLive.layout();
    fitHeight();
    panelBars.forEach((o) => wave(o.cv, o.id));
    pulse(28);
  }
  function fitHeight() {
    if (!w) return;
    let n = baseHeight;
    if (view === "list")
      n = max(baseHeight, listStart + (topicSearch.active ? topicSearch.height() : listH) + 43);
    if (view === "thread" || view === "editor") n = max(baseHeight, body.scrollHeight + (narrow ? 280 + (personalBudget.hidden ? 0 : 43) : 100));
    scene.style.height = round(n) + "px";
    heroY = baseHeight * 0.473;
  }
  // Reuse the same DOM nodes in both layouts so the text and its waveform travel together.
  function poseCard(item, x, y, cardW, cardH, sf, dx, z, f = 0) {
    let rot = (1 - f) * (-4 + 2.7 * dx + 2.5 * z),
      tilt = (1 - f) * (-10 + 12 * dx);
    let ty0 = (1 - f) * (16 - 8 * z);
    const shear = (1 - f) * (-7 + 6 * dx);
    item.style.transform =
      "translate3d(" +
      (x - cardW * 0.5).toFixed(2) +
      "px," +
      (y - cardH * 0.5).toFixed(2) +
      "px,0) perspective(820px) rotateY(" +
      tilt.toFixed(2) +
      "deg) rotateX(" +
      ty0.toFixed(2) +
      "deg) rotate(" +
      rot.toFixed(2) +
      "deg) skewX(" +
      shear.toFixed(2) +
      "deg) scale(" +
      sf.toFixed(4) +
      ")";
  }
  function lattice(sec) {
    const collecting = view !== "home";
    let progress = reduce.matches ? 1 : clamp((sec - flightStart) / flightDuration);
    const a = E((progress - 0.055) / 0.807);
    flat = mix(flyFrom, +collecting, a);
    if ((view !== "home" && view !== "list") || deck.hidden) return;
    deck.classList.toggle("inMotion", flat < 0.76);
    placeBoards();
    $(".orbitTrace").style.opacity = String(E((flat - 0.6) / 0.4));
    haloOrbit(progress, collecting);
    const rx = w * (narrow ? 0.335 : 0.303),
      ry = baseHeight * (narrow ? 0.385 : 0.392);
    const homeX = w * 0.5;
    const orbitCount = min(cardNodes.length, w <= 450 ? 5 : narrow ? 6 : w < 790 ? 7 : 8);
    for (let i = 0; i < cardNodes.length; i++) {
      const { item, far } = cardNodes[i];
      const angle = spin + (TAU * i) / orbitCount,
        z = sin(angle),
        dx = cos(angle);
      const delay = (collecting ? i : cardNodes.length - 1 - i) / max(cardNodes.length - 1, 1);
      const drift = E((progress - 0.066 - delay * 0.282) / 0.635);
      let f = mix(flyFrom, collecting ? 1 : 0, drift);
      const mid = sin(f * PI);
      const scale = narrow ? clamp(w / 555, 0.565, 0.825) : clamp(w / 937, 0.743, 1);
      const perspective = 1 + 0.095 * z + 0.105 * dx;
      const sf = mix(scale * perspective, 1, f);
      const x0 = homeX + rx * dx - 0.026 * w * z + px * (5 + z * 3),
        y0 = baseHeight * 0.473 + ry * z - dx * baseHeight * (narrow ? 0.036 : 0.058) + py * (5 + dx * 3);
      const x1 = rowX + rowW * 0.5,
        y1 = listStart + (rowH + rowGap) * i + rowH * 0.5;
      const x = mix(x0, x1, f) - mid * z * w * (narrow ? 0.049 : 0.075);
      const y = mix(y0, y1, f) + mid * (dx * baseHeight * 0.105 + ((i % 3) - 1) * 17);
      const open = E((f - 0.35) / 0.65),
        cardW = mix(ww, rowW, open),
        cardH = mix(hh, rowH, open);
      const over = hovered === i && f > 0.98;
      item.style.width = cardW.toFixed(1) + "px";
      item.style.height = cardH.toFixed(1) + "px";
      poseCard(item, x, y, cardW, cardH, sf, dx, z, f);
      item.style.zIndex = String(round(80 + 20 * z - 3 * i * f));
      const vis = i >= orbitCount ? E((f - 0.49) / 0.5) : 1;
      item.style.opacity = String(vis * mix(narrow ? 0.968 : 0.907 + 0.085 * z, 1, f));
      item.style.setProperty(
        "--title-size",
        mix(narrow ? 14.5 : w < 800 ? 13.2 : 14, narrow ? 14 : w < 755 ? 13 : 15, open).toFixed(2) + "px",
      );
      item.style.setProperty("--reserve", (narrow ? 86 : w < 735 ? 94 : 114) * E((f - 0.74) / 0.26) + "px");
      item.style.setProperty("--sub-size", mix(10.65, 11.5, open).toFixed(2) + "px");
      far.style.opacity = String(E((f - 0.8) / 0.19));
      item.disabled = f < 0.945 || !collecting;
      item.style.pointerEvents = item.disabled ? "none" : "auto";
    }
  }
  function returnHome() {
    halt();
    topicSearch.clear();
    group = 0;
    view = "home";
    hovered = -1;
    back.hidden = header.hidden = aside.hidden = target.hidden = pane.hidden = true;
    deck.hidden = landing.hidden = false;
    flightStart = now();
    flyFrom = flat;
    flightDuration = 1.63;
    setDeckDetails();
    note.textContent = forumSync?.message() ?? msg("demo");
    measure();
  }
  function gather() {
    if (view !== "home") return;
    halt();
    view = "list";
    forumSync?.resume();
    flightStart = now();
    flyFrom = flat;
    flightDuration = 2.14;
    landing.hidden = true;
    header.hidden = back.hidden = target.hidden = false;
    aside.hidden = true;
    pane.hidden = true;
    syncBoards();
    measure();
    enter(header, -7, 1210, 390);
    enter(back, 0, 920, 410);

    enter($(".budgetLabel", budget), 6, 1380, 390);
    if (!personalBudget.hidden) enter(personalBudget, 5, 1440, 365);
    if (!reduce.matches)
      $(".meter", budget).animate(
        [
          { clipPath: "inset(0 100% 0 0 round 8px)", opacity: 0 },
          { clipPath: "inset(0 0 0 0 round 8px)", opacity: 1 },
        ],
        { duration: 620, delay: 1420, fill: "backwards", easing: "cubic-bezier(.2,.8,.25,1)" },
      );

    pulse(70);
  }
  function toList() {
    halt();
    selectedTopic = null;
    view = "list";
    if (forum) {
      updateFeed();
      forumSync.schedule();
    }
    flat = flyFrom = 1;
    flightStart = -20;
    header.hidden = deck.hidden = false;
    target.hidden = false;
    aside.hidden = true;
    hovered = -1;
    back.hidden = false;
    pane.hidden = landing.hidden = true;
    syncBoards();
    setDeckDetails();
    enter(header, 6);
    enter(deck, 10);
    measure();
    pulse(42);
  }
  function choose(i) {
    if (view !== "list") return;
    let rect = cardNodes[i].item.getBoundingClientRect();
    group = i;
    hovered = -1;
    showGroup(true, rect);
  }

  let playbackBus = null;
  let actx = null,
    mon = null,
    node = null,
    bins,
    waveData,
    seq = 0,
    activeID = "",
    position = 0,
    audioAt = 0,
    duration = 0,
    playing = false,
    playFinish = null,
    pausePoint = 0;
  let panelBars = [],
    amp = 0,
    topBand = 0,
    attack = 0,
    prevPeak = 0,
    gain = 0,
    bass = 0,
    rowY = 0,
    flowY = 0,
    force = 0,
    lastArc = 0;
  let seqRun = false,
    timer = 0;
  let recorder = null,
    monitor = null,
    stream = null,
    recSession = 0,
    newBuf = null,
    files = new Map(),
    memo = new Map(),
    recordWave = null;

  function context() {
    if (!actx) {
      actx = new (window.AudioContext || window.webkitAudioContext)();
      mon = actx.createAnalyser();
      mon.fftSize = 1024;
      mon.smoothingTimeConstant = 0.53;
      bins = new Uint8Array(mon.frequencyBinCount);
      waveData = new Float32Array(mon.fftSize);
    }
    if (actx.state !== "running") actx.resume().catch(() => {});
    return actx;
  }
  async function decoded(id) {
    if (files.has(id)) return files.get(id);
    const memoKey = id;
    if (memo.has(memoKey)) return memo.get(memoKey);
    if (forum && !Object.hasOwn(packs, id)) {
      const clip = await forum.download(id);
      const buffer = await context().decodeAudioData(await clip.arrayBuffer());
      memo.set(id, buffer);
      return buffer;
    }
    let raw = atob(packs[id]),
      bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    let b = await context().decodeAudioData(bytes.buffer);
    memo.set(memoKey, b);
    return b;
  }
  function startFlow(row) {
    if (row && row.isConnected)
      rowY = row.getBoundingClientRect().top - scene.getBoundingClientRect().top + row.offsetHeight / 2;
    else rowY = 0;
    lastArc = now();
  }
  function stopAudio(keep = false) {
    seq++;
    if (node) {
      try {
        node.stop();
        node.disconnect();
      } catch {}
      node = null;
    }
    playing = false;
    playFinish = null;
    if (!keep) {
      activeID = "";
      position = pausePoint = 0;
      rowY = 0;
    }
    updatePlayers();
  }
  function stopRecord() {
    recSession++;
    pendingMic = false;
    onMicExit = null;
    clearTimeout(timer);
    if (recorder && recorder.state !== "inactive") {
      recorder.onstop = null;
      recorder.stop();
    }
    if (monitor) {
      try {
        monitor.disconnect();
      } catch {}
      monitor = null;
    }
    if (stream) {
      stream.getTracks().forEach((x) => x.stop());
      stream = null;
    }
    recorder = null;
    recordWave = null;
  }
  function halt() {
    clearTimeout(timer);
    seqRun = false;
    stopAudio();
    stopRecord();
    panelBars = [];
    newBuf = null;
    refreshEditor = null;
  }
  function updatePlayers() {
    for (const o of panelBars) {
      const active = o.id === activeID && playing;
      titleBtn(o.btn, active ? "pause" : "play", "");
      o.btn.setAttribute("aria-label", active ? msg("pause") : msg("play"));
      o.line.classList.toggle("active", active);
      if (o.id !== activeID) {
        o.label.textContent = timeLabel(stats[o.id][0]);
        wave(o.cv, o.id);
      }
    }
  }
  function runClip(id, row, finish = null, offset = 0) {
    stopAudio();
    let req = seq;
    activeID = id;
    position = pausePoint = offset;
    playFinish = finish;
    duration = stats[id][0];
    startFlow(row);
    function go(buffer) {
      if (req !== seq) return;
      if (buffer) {
        duration = buffer.duration;
        node = actx.createBufferSource();
        node.buffer = buffer;
        node.connect(mon);
        node.connect(playbackBus || actx.destination);
        position = min(offset, max(0, duration - 0.02));
        audioAt = actx.currentTime - position;
        node.onended = () => {
          if (req === seq && playing) finished();
        };
        node.start(0, position);
      } else {
        audioAt = now() - offset;
        note.textContent = msg("muted");
      }
      playing = true;
      updatePlayers();
      pulse(duration + 8);
    }
    try {
      context();
      decoded(id)
        .then((b) => go(b))
        .catch(() => go(null));
    } catch {
      go(null);
    }
  }
  function finished() {
    const fn = playFinish;
    stopAudio();
    if (fn) fn();
    forumSync?.resume();
    pulse();
  }
  function toggleClip(id, row) {
    clearTimeout(timer);
    seqRun = false;
    const sequenceBtn = $("[data-seq]");
    if (sequenceBtn) titleBtn(sequenceBtn, "play", msg("playAll"));
    if (id === activeID && playing) {
      pausePoint = position;
      stopAudio(true);
      return;
    }
    const at = activeID === id ? pausePoint : 0;
    runClip(id, row, null, at);
  }
  // Use the active audio stream for loudness, low bands and consonant transients.
  function cadence(sec, dt) {
    let a = 0,
      high = 0,
      low = 0;
    if (playing) {
      position = max(0, (node ? actx.currentTime : sec) - audioAt);
      if (position >= duration + 0.025) {
        finished();
        return;
      }
      let row = panelBars.find((o) => o.id === activeID);
      if (row) {
        row.label.textContent = timeLabel(duration - position);
        wave(row.cv, row.id, position / duration);
      }
    }
    if ((playing && node && actx.state === "running") || monitor) {
      mon.getFloatTimeDomainData(waveData);
      let power = 0;
      for (let i = 0; i < waveData.length; i++) power += waveData[i] * waveData[i];
      a = clamp((sqrt(power / waveData.length) - 0.004) * 7.9);
      a = pow(a, 0.67);
      mon.getByteFrequencyData(bins);
      const hz = actx.sampleRate / mon.fftSize;
      for (let j = 1; j < min(bins.length, 7000 / hz); j++) {
        if (j * hz < 600) low += bins[j];
        if (j * hz > 2100) high += bins[j];
      }
      low = clamp((low * hz) / (600 * 146)) * a;
      high = clamp((high * hz) / (4900 * 92)) * a;
    } else if (playing) {
      let shp = stats[activeID][1];
      a = clamp((shp.charCodeAt(min(shp.length - 1, floor((position * shp.length) / duration))) - 65) / 25);
      low = a * 0.68;
      high = a * 0.42;
    }
    if (a - prevPeak > 0.14 && sec - lastArc > 0.095) {
      lastArc = sec;
      force = clamp((a - prevPeak) * 2.55);
    }
    force *= exp(-dt * 5.8);
    prevPeak = a;
    attack = mix(attack, max(0, a - amp), 1 - exp(-dt * 22));
    amp = mix(amp, a, 1 - exp(-dt * (a > amp ? 40 : 8)));
    bass = mix(bass, low, 1 - exp(-dt * 14));
    topBand = mix(topBand, high, 1 - exp(-dt * 20));
    gain = mix(gain, playing || monitor ? 1 : 0, 1 - exp(-dt * 4));
    flowY = mix(flowY, rowY || heroY, 1 - exp(-dt * 5));
    if (recordWave) realtimeWave(recordWave);
  }
  function realtimeWave(cv) {
    const x = cv.clientWidth,
      y = cv.clientHeight;
    if (!x || !y) return;
    const c = pixels(cv, x, y);
    c.lineCap = "round";
    c.lineWidth = 1.75;
    const n = floor(x / 4);
    for (let i = 0; i < n; i++) {
      const f = (abs(i - n / 2) * 2) / n,
        bin = clamp(f * f * 148 + 1, 0, 245) | 0;
      let v = (bins && playing) || monitor ? bins[bin] / 255 : 0;
      v *= 0.22 + 0.78 * amp;
      const len = max(1, v * y * 0.43);
      c.strokeStyle = amp > 0.04 ? "#3868bb" : "#949ca9";
      c.beginPath();
      c.moveTo(i * 4 + 2, y / 2 - len);
      c.lineTo(i * 4 + 2, y / 2 + len);
      c.stroke();
    }
  }
  function profile(b) {
    const data = b.getChannelData(0);
    let vals = [];
    for (let j = 0; j < 88; j++) {
      let e = 0;
      const L = floor((data.length * j) / 88),
        R = floor((data.length * (j + 1)) / 88);
      for (let i = L; i < R; i++) e += data[i] * data[i];
      vals.push(sqrt(e / max(1, R - L)));
    }
    const peak = max(...vals, 0.0001);
    return [b.duration, vals.map((v) => String.fromCharCode(65 + round(25 * pow(v / peak, 0.65)))).join("")];
  }
  // The microphone is opened only by an explicit record action.
  let pendingMic = false,
    onMicExit = null;
  function releaseMic() {
    const reset = onMicExit;
    stopRecord();
    if (reset) reset();
  }
  async function requestMic(start, fail, reset) {
    stopAudio();
    clearTimeout(timer);
    stopRecord();
    if (!localMode || !navigator.mediaDevices?.getUserMedia) {
      fail("unavailable");
      return;
    }
    const check = recSession;
    pendingMic = true;
    onMicExit = reset;
    try {
      context();
      const incoming = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true },
        video: false,
      });
      if (check !== recSession) {
        incoming.getTracks().forEach((track) => track.stop());
        return;
      }
      pendingMic = false;
      stream = incoming;
      monitor = actx.createMediaStreamSource(stream);
      monitor.connect(mon);
      stream.getAudioTracks().forEach((track) =>
        track.addEventListener(
          "ended",
          () => {
            if (check === recSession) releaseMic();
          },
          { once: true },
        ),
      );
      start(check);
      pulse(65);
    } catch {
      if (check !== recSession) return;
      stopRecord();
      fail("noMic");
    }
  }
  function recordBegin(done, signal, cv) {
    if (!window.MediaRecorder) {
      signal("unavailable");
      return;
    }
    signal("permission");
    requestMic(
      (check) => {
        recordWave = cv;
        const parts = [];
        const session = (recorder = new MediaRecorder(stream));
        session.ondataavailable = (e) => {
          if (e.data.size) parts.push(e.data);
        };
        session.onstop = async () => {
          if (check !== recSession) return;
          stopRecord();
          const turn = recSession;
          try {
            const file = new Blob(parts, { type: session.mimeType });
            const result = await actx.decodeAudioData(await file.arrayBuffer());
            if (turn === recSession) done(result);
          } catch {
            if (turn === recSession) signal("retry");
          }
        };
        session.start();
        rowY = cv.getBoundingClientRect().top - scene.getBoundingClientRect().top;
        signal("recording");
        timer = setTimeout(() => {
          if (recorder === session && session.state === "recording") session.stop();
        }, 60000);
      },
      signal,
      () => signal("fileHint"),
    );
  }
  let seed = 513049;
  const rdm = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const cloudN = 21900,
    grain = new Float32Array(cloudN * 8),
    cosine = new Float32Array(2048),
    sine = new Float32Array(2048),
    bands = new Float32Array(2048 * 8);
  const norm = () => rdm() + rdm() + rdm() + rdm() - 2;
  for (let i = 0; i < 2048; i++) {
    cosine[i] = cos((i * TAU) / 2048);
    sine[i] = sin((i * TAU) / 2048);
  }
  for (let i = 0; i < cloudN; i++) {
    const k = i * 8,
      a = rdm(),
      b = rdm();
    grain[k] = rdm() * 2048;
    grain[k + 1] = (i % 5 === 0 ? -1 : 1) * (0.034 + rdm() * 0.034) * 2048;
    grain[k + 2] = norm() * (a < 0.162 ? 0.31 : 0.102);
    grain[k + 3] = b * 2 - 1;
    grain[k + 4] = norm();
    grain[k + 5] = rdm() ** 2;
    grain[k + 6] = rdm();
    grain[k + 7] = rdm() ** 1.62;
  }
  const layer = document.createElement("canvas"),
    ink = layer.getContext("2d");
  const colors = new Uint32Array(512);
  for (let i = 0; i < 512; i++) {
    const k = i / 511,
      d = pow(k, 0.72);
    colors[i] =
      (min(255, i) << 24) | (round(227 - 105 * d) << 16) | (round(169 - 106 * d) << 8) | round(87 - 66 * d);
  }
  let luminance, pigment, pc;
  function pool(width, height) {
    if (layer.width !== width || layer.height !== height || !pc) {
      layer.width = width;
      layer.height = height;
      pc = ink.createImageData(width, height);
      pigment = new Uint32Array(pc.data.buffer);
      luminance = new Float32Array(width * height);
    } else luminance.fill(0);
  }
  const history = [];
  let motor = 0,
    cx = 0,
    cy = 0,
    rad = 0,
    trav = 0,
    voicePhase = 0,
    focalHold = 0;
  function camera(sec, dt) {
    const moving = reduce.matches ? 0 : clamp((sec - flightStart) / flightDuration),
      journey = sin(moving * PI) ** 2;
    const deep = +["thread", "editor"].includes(view);
    expand = mix(expand, deep, 1 - exp(-dt * 5.7));
    const listing = view === "list" || view === "home";
    const targetRadius = listing ? orbitBox.radius : narrow ? 49 : min(w * 0.127, baseHeight * 0.145);
    const orbY = listing
      ? orbitBox.y
      : narrow
        ? 79
        : min(baseHeight * 0.444, baseHeight * 0.644 - targetRadius * 1.54);
    let tx0 = w * mix(0.5, narrow ? 0.5 : mix(0.222, 0.2, expand), flat),
      ty0 = mix(heroY, orbY, flat);
    const beat = reduce.matches ? 0 : clamp(1 - (sec - boardBeat) / 0.74);
    let R =
      mix(narrow ? min(w * 0.154, 69) : min(w * 0.112, baseHeight * 0.146), targetRadius, flat) *
      (1 + 0.12 * sin(beat * TAU) * beat);
    const activeLive = privateLive.active();
    const pose = privateLive.camera(sec, tx0, ty0, R);
    tx0 = pose.x;
    ty0 = pose.y;
    R = pose.radius;
    const a = reduce.matches ? 0 : amp,
      stage = activeLive ? 0 : gain;
    if (!reduce.matches) {
      motor += dt * (0.58 + a * 1.45 + journey * 0.88);
      voicePhase += dt * (a * 4.25 + 0.18 * gain);
    }
    const hoverY0 = narrow ? 0 : clamp((hoverY - ty0) * 0.19, -R * 0.48, R * 0.48);
    const soundHeight = (narrow ? 0 : clamp((flowY - ty0) * 0.18, -R * 0.54, R * 0.21)) * stage;
    const kick = journey * (view === "home" ? -1 : 1);
    const dx0 = 0.069 * sin(motor * 0.65) + 0.028 * cos(motor * 1.27) + px * 0.063;
    const dy0 = 0.068 * cos(motor * 0.71) + py * 0.063;
    const drifting = activeLive
      ? privateLive.side() * R * 0.16 * amp
      : sin(voicePhase + 0.21) * R * gain * (narrow ? 0.4 : 0.33);
    const still = reduce.matches ? 0 : 1;
    const x =
      tx0 +
      still *
        (R * dx0 + drifting + kick * sin(PI * moving * 2) * min(w * 0.233, 184) + focalHold * R * 0.075);
    const y =
      ty0 +
      still *
        (R * dy0 +
          gain * R * (activeLive ? 0.065 : narrow ? 0.16 : 0.212) * sin(voicePhase * 1.64 + 0.5) +
          kick * R * 1.06 * sin(moving * TAU - 0.475) +
          soundHeight +
          hoverY0 * focalHold);
    R *= 1 + still * (0.012 * sin(motor * 1.23) + 0.036 * a + 0.14 * force + 0.09 * focalHold);
    const squeeze = journey * 0.88 + pose.stretch;
    const q = 1 + journey * 0.22 * sin(PI * moving * 2 + 0.8);
    cx = x;
    cy = y;
    rad = R * q;
    trav = journey;
    history.unshift([x, y, rad, squeeze, a, bass, topBand, sec]);
    while (history.length > 112 || (history.length > 1 && sec - history[history.length - 1][7] > 1.19))
      history.pop();
  }
  const trail = new Float32Array(128 * 7);
  // Sample the recent path at different delays, then accumulate subpixel point intensity.
  function dustLayer(c, sec) {
    let k = 0,
      l = cx,
      u = cx,
      top = cy,
      bot = cy,
      big = rad;
    const tailTime = reduce.matches ? 0 : 0.43 + trav * 0.35 + gain * 0.31;
    for (let i = 0; i < 128; i++) {
      const j = 7 * i,
        stamp = sec - (i * tailTime) / 127;
      while (k + 1 < history.length && history[k + 1][7] > stamp) k++;
      const p = history[k],
        n = history[k + 1] || p,
        frac = p === n ? 0 : clamp((p[7] - stamp) / max(0.0001, p[7] - n[7]));
      for (let m = 0; m < 7; m++) trail[j + m] = mix(p[m], n[m], frac);
      l = min(l, p[0]);
      u = max(u, p[0]);
      top = min(top, p[1]);
      bot = max(bot, p[1]);
      big = max(big, p[2]);
    }
    const scale = min(2.25, max(1.72, devicePixelRatio || 1)),
      pad = big * 1.7;
    const X = floor(max(0, l - pad)),
      Y = floor(max(0, top - pad)),
      W = max(80, Math.ceil(((min(w, u + pad) - X) * scale) / 64) * 64),
      H = max(80, Math.ceil(((min(baseHeight, bot + pad) - Y) * scale) / 64) * 64);
    pool(W, H);
    const phase = 2.84 + 0.72 * sin(0.5 * motor) - 0.36 * px + 0.4 * gain * sin(voicePhase),
      t1 = t * 0.87;
    for (let i = 0; i < 2048; i++) {
      const ang = (TAU * i) / 2048,
        j = i * 8;
      const ridge = sin(ang * 2 + motor * 0.72),
        ripple = cos(ang * 3 - motor * 0.59),
        br = pow(abs(cos(ang - phase)), 4.4);
      const fold = sin(ang * 2.0 + motor * 0.47 + 1.55);
      bands[j] = 0.857 + 0.089 * ridge + 0.041 * ripple + 0.013 * sin(ang * 7 + t1);
      bands[j + 1] = 0.052 + 0.11 * (0.5 + 0.5 * fold);
      bands[j + 2] = 0.14 * ripple + 0.088 * ridge;
      bands[j + 3] = 0.57 + br * 0.95 - 0.15 * sin(ang + t1 * 0.35);
      bands[j + 4] = cos(ang * 2.0 + motor * 0.81);
      bands[j + 5] = cos(5 * ang - t1 * 0.7);
      bands[j + 6] = sin(ang * 9 - motor * 2.6);
      bands[j + 7] = 0.13 * sin(ang * 4 + motor * 1.42);
    }
    const dir = cos(motor * 0.65) * 0.33,
      rot = -0.47 + 0.14 * sin(motor * 0.45) + py * 0.13,
      ca = cos(rot),
      sa = sin(rot);
    const n = cloudN;
    const speakingSide = privateLive.side();
    for (let i = 0; i < n; i++) {
      const j = i * 8,
        q = grain[j + 7],
        m = floor(q * 127) * 7;
      const spinA = grain[j] + motor * grain[j + 1] + grain[j + 2] * 71 + 131072;
      const index = floor(spinA) & 2047,
        b = index * 8,
        eps = (spinA - floor(spinA)) * 0.00306796;
      const co = cosine[index] - eps * sine[index],
        si = sine[index] + eps * cosine[index];
      const a = trail[m + 4],
        hi = trail[m + 6],
        lo = trail[m + 5],
        s = trail[m + 3];
      const fx = grain[j + 2],
        ga = grain[j + 3],
        jitter = grain[j + 4],
        depth = bands[b + 2] + ga * 0.31 + fx * 0.53;
      const noise = (ga * bands[b + 1] + fx) * cfg.dispersion;
      const mvt =
        (0.16 * lo * bands[b + 4] + 0.11 * hi * bands[b + 6] + a * 0.17) * (1 + 0.83 * speakingSide * co);
      const dist = bands[b] + noise * (0.64 + 0.71 * a) + 0.15 * depth * bands[b + 5] + mvt;
      const dr = co * dist + 0.17 * depth + 0.09 * ga * bands[b + 4];
      const dh =
        si * (dist * 0.88 + bands[b + 7]) + 0.37 * depth + dir * ga * 0.25 + 0.041 * jitter * (1 + hi);
      const U = dr * ca - dh * sa,
        V = dh * ca + dr * sa;
      const r = trail[m + 2] * scale * (1 + depth * 0.105) * (1 - s * 0.12);
      const xx = (trail[m] - X) * scale + r * (U * (1 + 0.28 * s) + s * fx * 0.6);
      const yy = (trail[m + 1] - Y) * scale + r * (V * (1 - s) + s * (co * si * 0.22 + ga * 0.08));
      const x = floor(xx),
        y = floor(yy);
      if (x < 2 || x >= W - 2 || y < 2 || y >= H - 2) continue;
      const off = y * W + x;
      const near = 1 - 0.44 * abs(depth);
      const opacity = clamp((U * U + V * V - 0.105) * 3.2 + 0.6 * s) * near;
      let v = opacity * (0.25 + grain[j + 5] * 0.9) * bands[b + 3] * (1.26 - 0.67 * q) * (1 + 0.36 * a);
      if (abs(fx) > 0.26) v *= 0.52;
      const e = v * (238 + 64 * scale) * (1 - s * 0.56) * min(1.1, r / 160 + 0.38);
      const x1 = xx - x,
        y1 = yy - y,
        q1 = e * (1 - y1),
        q2 = e * y1;
      luminance[off] += q1 * (1 - x1);
      luminance[off + 1] += q1 * x1;
      luminance[off + W] += q2 * (1 - x1);
      luminance[off + W + 1] += q2 * x1;
      if (grain[j + 6] > 0.85 && depth > -0.1) {
        const z = e * 0.23;
        luminance[off - 1] += z;
        luminance[off - W] += z;
        luminance[off + 1] += z;
        luminance[off + W] += z;
      }
    }
    for (let j = 0; j < W * H; j++) pigment[j] = colors[min(511, luminance[j] | 0)];
    ink.putImageData(pc, 0, 0);
    c.save();
    c.globalCompositeOperation = "multiply";
    const glow = c.createRadialGradient(cx, cy, 0, cx, cy, rad * 1.64);
    glow.addColorStop(0, "rgba(231,246,255,0)");
    glow.addColorStop(0.32, "rgba(227,243,255,.06)");
    glow.addColorStop(0.56, "rgba(183,217,252,.22)");
    glow.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = glow;
    c.fillRect(cx - rad * 1.7, cy - rad * 1.7, rad * 3.4, rad * 3.4);
    c.drawImage(layer, X, Y, W / scale, H / scale);
    c.restore();
  }
  function relate(c, sec) {
    if (view === "home" || privateLive.active() || narrow || trav > 0.04) return;
    const a = max(gain * (rowY ? 1 : 0), focalHold * 0.47);
    if (a < 0.012) return;
    const x0 = cx + rad * 0.43,
      y0 = cy,
      x1 = view === "list" ? rowX - 1 : w * 0.415,
      y1 = hovered >= 0 ? hoverY : flowY;
    const v = 0.83 + 0.22 * sin(sec * 0.48);
    const n = 1120;
    for (let i = 0; i < n; i++) {
      const j = i * 8;
      let f = (grain[j + 6] + motor * 0.78) % 1;
      const k = sin(f * PI),
        en = trail[floor(f * 120) * 7 + 4];
      const x = mix(x0, x1, f),
        y =
          mix(y0, y1, E(f)) +
          k *
            (cos(f * 6.28 + motor * 2.5 + grain[j + 3] * 0.65) * (6 + en * 20) +
              grain[j + 4] * (4 + en * 12) +
              sin(f * 3 + motor * 0.6) * 12);
      c.fillStyle = "rgba(39,119,209," + clamp((0.4 + grain[j + 5]) * (0.23 + 0.56 * en) * a * k * v) + ")";
      c.fillRect(x, y, 0.85 + grain[j + 6] * 0.5, 0.9);
    }
  }
  const trace = new Float32Array(72);
  let lineAt = -1;
  function voiceTrail(c, sec) {
    if (sec - lineAt > 0.023) {
      trace.copyWithin(1, 0, 71);
      trace[0] = reduce.matches ? 0 : amp * 0.64 + topBand * 0.23 + attack * 0.96;
      lineAt = sec;
    }
    const r = rad,
      half = r * 0.542;
    c.save();
    c.translate(cx, cy);
    c.lineWidth = max(0.95, min(1.6, rad * 0.014));
    c.lineCap = "round";
    for (let n = 0; n < 43; n++) {
      const x = n / 42,
        ratio = x * 2 - 1,
        stretch = 1 - ratio * ratio;
      const d = trace[42 - n],
        a = stretch * stretch;
      const idle = max(0.08, 0.016 * r * a * (0.55 + 0.45 * cos(3 * t + 17 * x)) ** 2);
      const wave = idle + d * r * 0.265 * stretch * (0.69 + 0.25 * sin(n * 15.744 + 10 * d));
      const X = ratio * half,
        offset = r * 0.029 * sin(x * 6 + t) * gain * (1 - trav);
      c.strokeStyle = "rgba(38,88,155," + (1 - trav) * (0.13 + 0.31 * stretch + 0.47 * d) + ")";
      c.beginPath();
      c.moveTo(X, offset - wave);
      c.lineTo(X, offset + wave);
      c.stroke();
    }
    c.restore();
  }
  function paint(sec, dt) {
    if (w < 1) return;
    const c = pixels(sky, w, baseHeight, Math.min(2, devicePixelRatio || 1.5));
    camera(sec, dt);
    dustLayer(c, sec);
    voiceTrail(c, sec);
    relate(c, sec);
  }
  function loop(millis) {
    raf = 0;
    if (!w || document.hidden) return;
    const sec = millis * 0.001,
      dt = clamp(sec - ts, 0.001, 0.053);
    ts = sec;
    cadence(sec, dt);
    if (!reduce.matches) {
      t += dt * cfg.pace;
      spin -= dt * cfg.turn * 0.118 * (1 - flat);
      outer += dt * cfg.turn * 0.079 * (1 - flat);
      ringAngle += dt * cfg.turn * 0.162 * (1 - flat);
      const k = 1 - exp(-dt * 8);
      px = mix(px, tx, k);
      py = mix(py, ty, k);
      hoverY = mix(hoverY, targetY, k);
      focalHold = mix(focalHold, +(hovered !== -1), k);
    }
    lattice(sec);
    privateLive.frame(sec, dt);
    paint(sec, dt);
    if (
      ((sec < until || (localMode && view === "home") || privateLive.active()) && !reduce.matches) ||
      sec - flightStart < flightDuration ||
      playing ||
      privateLive.needsFrame() ||
      monitor ||
      seqRun
    )
      raf = requestAnimationFrame(loop);
  }

  function voteBar(parent, m) {
    const bar = el(parent, "div", "vote");
    const a = button(bar, "tiny", "up", "", () => vote(1), msg("up")),
      total = el(bar, "span", "", String(m.score + m.vote)),
      d = button(bar, "tiny", "down", "", () => vote(-1), msg("down"));
    async function vote(val) {
      const next = m.vote === val ? 0 : val;
      a.disabled = d.disabled = true;
      try {
        if (forum) await forumSync.vote(m, next);
        else m.vote = next;
        sync();
      } catch {
        note.textContent = msg("forumFailed");
      } finally {
        a.disabled = d.disabled = false;
      }
    }
    function sync() {
      total.textContent = String(m.score + m.vote);
      a.classList.toggle("chosen", m.vote === 1);
      d.classList.toggle("chosen", m.vote === -1);
      a.setAttribute("aria-pressed", String(m.vote === 1));
      d.setAttribute("aria-pressed", String(m.vote === -1));
    }
    sync();
  }
  function renderVoice(parent, p, index) {
    const line = el(parent, "div", "voice" + (index === 0 ? " root" : ""));
    if (index) {
      const meta = el(line, "div", "meta");
      if (p.owner) el(meta, "span", "author", msg("op"));
      el(meta, "span", "", age(p));
      if (p.mine) el(meta, "span", "author", msg("mine"));
    }
    const r = el(line, "div", "playrow");
    const b = button(r, "listen", "play", "", () => toggleClip(p.id, r), msg("play"));
    const holder = button(r, "wav", "", "", () => toggleClip(p.id, r), msg("listen"));
    const cv = el(holder, "canvas");
    cv.setAttribute("aria-hidden", "true");
    const stamp = el(r, "time", "", timeLabel(stats[p.id][0]));
    panelBars.push({ cv, id: p.id, label: stamp, btn: b, line });
    const translated = !!p.txt && current().audio !== locale;
    const cap = el(line, "div", "caption");
    const words = el(cap, "span", "", p.txt);
    if (translated) {
      let original = false;
      const flip = button(cap, "flipText", "", msg("original"), () => {
        original = !original;
        words.textContent = original ? p.original : p.txt;
        words.lang = languages[original ? current().audio : locale].tag;
        flip.textContent = msg(original ? "translation" : "original");
        fitHeight();
      });
    }
    cap.hidden = !(p.caption ?? (translated && index === 0));
    const tools = el(line, "div", "tools");
    voteBar(tools, p);
    button(tools, "tiny", "reply", msg("reply"), () => edit(index));
    personal.addTranslation(tools, line, p);
    if (p.txt) {
      const cc = button(tools, "tiny", "cc", msg("captions"), () => {
        p.caption = cap.hidden;
        cap.hidden = !p.caption;
        cc.classList.toggle("on", !cap.hidden);
        cc.setAttribute("aria-pressed", String(!cap.hidden));
        fitHeight();
      });
      cc.classList.toggle("on", !cap.hidden);
      cc.setAttribute("aria-pressed", String(!cap.hidden));
    }
    if (index === 0 && current().posts.length > 1) {
      const roots = current().posts.filter((p) => p.parent === 0);
      const more = button(
        tools,
        "tiny",
        "chat",
        String(current().posts.length - 1),
        () => {
          const collapse = roots.some((p) => !p.fold);
          roots.forEach((p) => (p.fold = collapse));
          showGroup(false);
        },
        msg("toggle"),
      );
      more.setAttribute("aria-expanded", String(roots.some((p) => !p.fold)));
    }
    return line;
  }
  function showDiscussion(play) {
    const a = current(),
      tree = a.posts;
    const rootVoice = renderVoice(body, tree[0], 0);
    const comments = el(body, "div", "replies"),
      row = el(comments, "div", "replyHeader");
    el(row, "span", "", tree.length > 1 ? msg("replies", tree.length - 1) : msg("empty"));
    if (tree.length > 1) {
      const auto = button(row, "tiny", "play", msg("playAll"), () => {
        if (seqRun) {
          clearTimeout(timer);
          seqRun = false;
          stopAudio();
          titleBtn(auto, "play", msg("playAll"));
          return;
        }
        seqRun = true;
        titleBtn(auto, "pause", msg("stopAll"));
        function advance(i) {
          if (!seqRun) return;
          if (i >= panelBars.length) {
            titleBtn(auto, "play", msg("playAll"));
            seqRun = false;
            return;
          }
          const m = panelBars[i];
          runClip(m.id, m.line, () => {
            if (seqRun) timer = setTimeout(() => advance(i + 1), 360);
          });
        }
        advance(0);
      });
      auto.dataset.seq = "1";
      function branch(p, k, depth) {
        const m = tree[k],
          holder = el(p, "div", "branch");
        const sub = tree.map((item, j) => (item.parent === k ? j : -1)).filter((j) => j !== -1);
        const fold = button(
          holder,
          "fold",
          "",
          m.fold ? "+" : "−",
          () => {
            m.fold = !m.fold;
            showGroup(false);
          },
          m.fold ? msg("expand") : msg("collapse"),
        );
        fold.setAttribute("aria-expanded", String(!m.fold));
        if (depth >= 4) holder.style.marginLeft = "-11px";
        if (m.fold) {
          button(holder, "tiny", "", sub.length ? msg("openThread") : msg("openReply"), () => fold.click());
          return;
        }
        renderVoice(holder, m, k);
        sub.forEach((j) => branch(holder, j, depth + 1));
      }
      tree.forEach((m, i) => {
        if (m.parent === 0) branch(comments, i, 0);
      });
    } else button(comments, "tiny", "reply", msg("firstReply"), () => edit(0));
    if (play) runClip(tree[0].id, rootVoice);
  }
  function showGroup(play = false, from = null) {
    halt();
    view = "thread";
    flat = flyFrom = 1;
    flightStart = -10;
    header.hidden = deck.hidden = landing.hidden = true;
    back.hidden = aside.hidden = pane.hidden = target.hidden = false;
    $(".back span").textContent = labelForBoard();
    target.disabled = false;
    target.classList.remove("toHot");
    $(".slogan").textContent = current().sub;
    $(".note").textContent = msg("anon");
    target.setAttribute("aria-label", msg("listenOP"));
    body.replaceChildren();
    const bar = el(body, "div", "bar"),
      tabs = el(bar, "div", "tabs");
    el(tabs, "span", "threadLabel", msg("discussion"));
    if (current().board != null) {
      const link = button(tabs, "liveLink", "", "Live", () => privateLive.open(link, current().board));
      link.prepend(el(link, "i", "liveIcon"));
    }
    el(bar, "div", "subtle", current().sub + " · " + age(current().posts[0]));
    el(body, "h2", "", current().title);
    note.textContent = forumSync?.message() ?? msg("session");
    forumSync?.resume();
    showDiscussion(play);
    if (narrow) scene.style.height = "auto";
    measure();
    if (from && !reduce.matches) {
      const b = body.getBoundingClientRect();
      body.animate(
        [
          {
            transformOrigin: "50% 0",
            transform: "translate(" + (from.left - b.left) + "px," + (from.top - b.top) + "px) scale(.94)",
            opacity: 0.27,
          },
          { transformOrigin: "50% 0", transform: "translate(0,0) scale(1)", opacity: 1 },
        ],
        { duration: 515, easing: "cubic-bezier(.17,.79,.22,1)" },
      );
    } else enter(body, 4, 0, 245);
    pulse(38);
  }
  function edit(parent, draftTitle = "") {
    const creation = parent < 0,
      originGroup = group;
    halt();
    view = "editor";
    header.hidden = deck.hidden = landing.hidden = target.hidden = true;
    pane.hidden = back.hidden = false;
    body.replaceChildren();
    const form = el(body, "div", "editor"),
      title = el(form, "h2");
    let sub, headingInput, topic, communityLabel, titleLabel, recordingId;
    if (creation) {
      const s = el(form, "label");
      communityLabel = el(s, "span");
      sub = el(s, "input");
      sub.type = "text";
      sub.maxLength = 24;
      if (activeBoard !== null) sub.value = boardName(activeBoard);
      sub.setAttribute("list", "vc-community-options");
      const options = el(form, "datalist");
      options.id = "vc-community-options";
      const t = el(form, "label");
      titleLabel = el(t, "span");
      headingInput = el(t, "input");
      headingInput.type = "text";
      headingInput.maxLength = 90;
      headingInput.value = draftTitle;
    } else topic = el(form, "div", "subtle");
    const cv = el(form, "canvas", "liveWave");
    cv.setAttribute("aria-hidden", "true");
    const status = el(form, "span", "subtle");
    status.setAttribute("aria-live", "polite");
    const choices = el(form, "div", "foot");
    const picker = el(form, "input", "");
    picker.type = "file";
    picker.accept = "audio/*";
    picker.hidden = true;
    const preview = button(choices, "tiny", "play", "", () => {
      if (activeID === "take" && playing) {
        stopAudio();
        titleBtn(preview, "play", msg("preview"));
        return;
      }
      titleBtn(preview, "pause", msg("pause"));
      runClip("take", cv, () => titleBtn(preview, "play", msg("preview")));
    });
    const recBtn = localMode
      ? button(choices, "tiny", "mic", "", () => {
          if (recorder?.state === "recording") {
            recorder.stop();
            return;
          }
          if (pendingMic) {
            releaseMic();
            return;
          }
          recordBegin(ready, signal, cv);
        })
      : null;
    const choose = button(choices, "tiny", "", "", () => {
      if (stream || pendingMic) releaseMic();
      stopAudio();
      signal(newBuf ? "ready" : localMode ? "fileHint" : "previewHint");
      picker.value = "";
      picker.click();
    });
    let statusKey = localMode ? "fileHint" : "previewHint";
    function signal(key) {
      statusKey = key;
      status.textContent = msg(key, newBuf ? timeLabel(newBuf.duration) : "");
      const busy = key === "recording" || key === "permission";
      preview.hidden = !newBuf || busy;
      const hearing = activeID === "take" && playing;
      titleBtn(preview, hearing ? "pause" : "play", msg(hearing ? "pause" : "preview"));
      if (recBtn) titleBtn(recBtn, busy ? "stop" : "mic", msg(busy ? "stop" : newBuf ? "redo" : "record"));
      if (newBuf && !busy) wave(cv, "take");
      if (!newBuf && !busy) cv.getContext("2d").clearRect(0, 0, cv.width, cv.height);
      post.disabled = busy || publishing;
      fitHeight();
    }
    function ready(b) {
      clearTimeout(timer);
      stopAudio();
      recordingId = null;
      newBuf = b;
      files.set("take", b);
      stats.take = profile(b);
      recordWave = null;
      signal("ready");
    }
    picker.onchange = async () => {
      const f = picker.files[0];
      if (!f) return;
      const req = ++recSession;
      try {
        if (f.size > 20 * 1024 * 1024) throw Error("big");
        const ctx = context(),
          decodedFile = await ctx.decodeAudioData(await f.arrayBuffer());
        if (view !== "editor" || recSession !== req) return;
        if (decodedFile.duration > 90) {
          signal("fileLength");
          return;
        }
        ready(decodedFile);
      } catch {
        if (req === recSession) signal("fileSize");
      }
    };
    const notice = forum ? el(form, "div", "subtle publishNotice") : null;
    const foot = el(form, "div", "foot");
    const cancel = () => {
      if (creation) toList();
      else {
        group = originGroup;
        showGroup(false);
      }
    };
    const post = button(foot, "pill", "", "", async () => {
      if (publishing) return;
      if (creation && (!sub.value.trim() || !headingInput.value.trim())) {
        signal("missing");
        return;
      }
      if (!newBuf || monitor || pendingMic) {
        signal("needAudio");
        return;
      }
      const community = creation ? sub.value.trim() : null;
      const known = creation ? boardIcons.findIndex((_, i) =>
        langKeys.some((k) => boardName(i, k).toLowerCase() === community.toLowerCase()),
      ) : -1;
      const board = known < 0 ? null : known;
      const id = forum ? (recordingId ??= crypto.randomUUID()) : "local-" + files.size + "-" + round(now() * 1000);
      const heading = creation ? headingInput.value.trim() : null;
      if (forum) {
        const record = {
          id, board, community, title: heading, parent_id: creation ? null : current().posts[parent].id,
          duration_ms: Math.max(1, Math.round(newBuf.duration * 1000)), wave: stats.take[1],
        };
        stopAudio();
        publishing = true;
        const controls = [sub, headingInput, preview, recBtn, choose, cancelButton, $(".back")].filter(Boolean);
        for (const control of controls) control.disabled = true;
        signal("publishing");
        try {
          await forum.publish(record, await speechMp3(newBuf, lamejs.Mp3Encoder));
          forumSync.published();
        } catch {
          statusKey = "forumFailed";
          return;
        } finally {
          publishing = false;
          for (const control of controls) control.disabled = false;
          if (statusKey === "forumFailed") signal(statusKey);
        }
      }
      files.set(id, newBuf);
      stats[id] = stats.take;
      const sample = {
        id,
        cloud: !!forum,
        createdAt: new Date().toISOString(),
        parent,
        txt: "",
        mine: true,
        owner: creation || !!current()?.posts[0].mine,
        vote: 0,
        score: 1,
        fold: false,
        caption: null,
      };
      if (creation) {
        allGroups.unshift({
          board,
          sub: board === null ? community : boardName(board),
          title: heading,
          posts: [sample],
        });
        topicSearch.clear();
        activeBoard = board;
        if (!forum) updateFeed();
        toList();
      } else {
        current().posts.push(sample);
        current().posts[parent].fold = false;
        showGroup(false);
      }
    });
    const cancelButton = button(foot, "tiny", "", "", cancel);
    refreshEditor = () => {
      $(".back span").textContent = msg("cancel");
      $(".slogan").textContent = msg(creation ? "newThread" : "voiceReply");
      $(".note").textContent = msg(forum ? "anon" : "localOnly");
      if (notice) notice.textContent = msg("publishNotice");
      note.textContent = forumSync?.message() ?? msg("privacy");
      title.textContent = msg(creation ? "createTitle" : "replyTitle");
      if (creation) {
        communityLabel.textContent = msg("community");
        sub.placeholder = msg("communityHint");
        const list = $("datalist", form);
        list.replaceChildren();
        boardIcons.forEach((_, i) => {
          el(list, "option").value = boardName(i);
        });
        if (activeBoard !== null && langKeys.some((k) => sub.value === boardName(activeBoard, k)))
          sub.value = boardName(activeBoard);
        titleLabel.textContent = msg("title");
        headingInput.placeholder = msg("titleHint");
      } else topic.textContent = current().title;
      choose.textContent = msg("choose");
      post.textContent = msg(forum ? "postPublic" : "send");
      cancelButton.textContent = msg("cancel");
      signal(statusKey);
    };
    refreshEditor();
    back.dataset.return = creation ? "list" : "thread";
    measure();
    enter(form);
  }
  function previous() {
    if (publishing) return;
    if (privateLive.active()) return privateLive.back();

    if (view === "list" && activeBoard !== null) openBoard(null);
    else if (view === "list") returnHome();
    else if (view === "editor" && back.dataset.return === "thread") showGroup(false);
    else if (view !== "home") toList();
  }
  landing.addEventListener("click", gather);
  $(".back").addEventListener("click", previous);
  target.addEventListener("click", () => {
    if (view === "list") openBoard(null);
    if (view === "thread") toggleClip(current().posts[0].id, $(".root"));
  });
  const boardLiveLink = $(".liveLink", header);
  boardLiveLink.addEventListener("click", () => privateLive.open(boardLiveLink, activeBoard));
  $(".create").addEventListener("click", () => edit(-1));
  root.addEventListener("keydown", (e) => {
    if (
      e.key === "Escape" &&
      !supportDialog.open &&
      !$(".createLiveDialog").open &&
      e.target !== languagePicker
    ) {
      if (view === "list" && topicSearch.active) topicSearch.clear();
      else previous();
    }
  });
  scene.addEventListener("pointermove", (e) => {
    const b = scene.getBoundingClientRect();
    tx = clamp(((e.clientX - b.left) / w) * 2 - 1, -1, 1);
    ty = clamp(((e.clientY - b.top) / baseHeight) * 2 - 1, -1, 1);
    pulse(55);
  });
  scene.addEventListener("pointerleave", () => {
    tx = ty = 0;
    hovered = -1;
    pulse(21);
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      stopAudio();
      releaseMic();
      clearTimeout(timer);
      seqRun = false;
      const playAll = $("[data-seq]");
      if (playAll) titleBtn(playAll, "play", msg("playAll"));
      privateLive.suspend();
      if (refreshEditor) refreshEditor();
    } else pulse(32);
  });
  window.addEventListener("pagehide", halt);
  if (localMode) window.addEventListener("resize", measure);
  new ResizeObserver(() => {
    if (scene.clientWidth !== w) measure();
  }).observe(scene);
  reduce.addEventListener("change", () => pulse());
  __BOARDS__;
  __PRIVATE_LIVE__;
  __NAVIGATION__;
  __FORUM_SYNC__
  navCopy();
  updateFeed();
  measure();
  pulse(90);
  forumSync?.start();
  if (localMode && location.hash === "#personal-api") openPanel("personal");
  if (globalThis.Tweak) {
    const tr = new Tweak({ container: root, onChange: () => pulse(25) });
    tr.addSlider(cfg, "turn", { label: msg("speed"), min: 0.15, max: 1.72, step: 0.05 });
    tr.addSlider(cfg, "dispersion", { label: msg("spread"), min: 0.3, max: 1.8, step: 0.05 });
    tr.addSlider(cfg, "pace", { label: msg("flow"), min: 0.3, max: 1.8, step: 0.05 });
  }
})();
