// Each board is keyed by topic metadata. Switching languages never changes board identity.
const sections = __SECTIONS__;
const boardIcons = sections.map((section) => section.icon);
const boardStarts = sections.map((_, id) => topicMeta.findIndex((topic) => topic.board === id));
const satellites = $(".boardOrbit");
const boardButtons = boardIcons.map((d, id) => {
  const glyph = "section" + id;
  shapes[glyph] = d;
  const b = button(satellites, "boardNode", glyph, "", () => openBoard(activeBoard === id ? null : id));
  const label = el(b, "span", "boardName");
  return { b, label };
});
const boardName = (id, lang = locale) => translations[lang][boardStarts[id]][0];
const labelForBoard = () => (activeBoard === null ? msg("topics") : boardName(activeBoard));
const isFeatured = (g) => g.example === undefined || g.example === boardStarts[g.board];
function updateFeed() {
  groups = allGroups.filter((g) => (activeBoard === null ? isFeatured(g) : g.board === activeBoard));
  if (activeBoard === null) {
    // Keep user posts in insertion order, followed by one lead post per board.
    const rank = (g) => (g.example === undefined ? Number.MAX_SAFE_INTEGER : topicMeta[g.example].score);
    groups.sort((a, b) => rank(b) - rank(a));
  }
  group = 0;
  hovered = -1;
  buildDeck();
}
function syncBoards() {
  topicSearch.localize();
  satellites.setAttribute("aria-label", msg("community"));
  boardButtons.forEach(({ b, label }, i) => {
    label.textContent = boardName(i);
    b.setAttribute("aria-label", boardName(i));
    b.setAttribute("aria-pressed", String(i === activeBoard));
  });
  $(".tabs button", header).textContent = labelForBoard();
  $(".tabs", header).setAttribute("aria-label", msg("browse"));
  deck.setAttribute("aria-label", labelForBoard());
  if (view === "list") {
    $(".back span").textContent = activeBoard === null ? msg("back") : msg("topics");
    target.setAttribute("aria-label", msg("topics"));
    target.disabled = activeBoard === null;
    target.classList.toggle("toHot", !target.disabled);
    $(".hotReturn", target).textContent = msg("topics");
    note.textContent = forumSync?.message() ?? msg("localDemo");
  }
}
function openBoard(id) {
  if (view !== "list" || activeBoard === id) return;
  halt();
  topicSearch.clear();
  activeBoard = id;

  flat = flyFrom = 1;
  flightStart = -20;
  updateFeed();
  syncBoards();
  measure();
  lattice(now());
  if (!reduce.matches) {
    const direction = id === null ? -1 : 1;
    cardNodes.forEach(({ item }, i) => {
      item.animate(
        [
          { opacity: 0, translate: -17 * direction + "px 8px" },
          { opacity: 1, translate: "0px 0px" },
        ],
        {
          duration: 355,
          delay: Math.min(i, 8) * 31,
          easing: "cubic-bezier(.19,.78,.17,1)",
          fill: "backwards",
        },
      );
    });
    enter($(".tabs", header), 4, 0, 240);
    boardBeat = now();
  }
  pulse(32);
}
function boardGeometry() {
  const x = narrow ? w * 0.5 : w * 0.222;
  const rx = narrow ? min(w * 0.337, 150) : min(x - 48, baseHeight * 0.285, 225);
  const ry = narrow ? 114 : min(baseHeight * 0.232, rx * 1.13 + 12, 206);
  const y = narrow ? 143 : baseHeight * 0.396;
  const radius = min(rx * 0.6, ry * 0.605, narrow ? 64 : 113);
  return { x, y, rx, ry, radius };
}
let boardBeat = -10,
  ringAngle = -0.2,
  orbitBox;
function placeBoards() {
  const onList = view === "list";
  const active = onList && flat > 0.965;
  satellites.hidden = !onList && view !== "home";
  if (satellites.hidden) return;
  satellites.inert = !active;
  const { x, y, rx, ry } = orbitBox;
  const movement = 1 - flat;
  const hRadius = min(w * 0.167, baseHeight * 0.25);
  const show = E((flat - 0.46) / 0.48);
  const angle = (ringAngle - Math.round(ringAngle / TAU) * TAU) * movement;
  for (const [i, { b, label }] of boardButtons.entries()) {
    const a = ((sections[i].slot + 0.5) * TAU) / sections.length - PI / 2;
    const s = sin(a + angle),
      c = cos(a + angle);
    const startX = w * 0.5 + hRadius * (c - s * 0.125) + px * 6;
    const startY = heroY + hRadius * (s * 0.98 - c * 0.13) + py * 6;
    // Leave a readable gap between the two labels that share the top and
    // bottom rows on a narrow ring, without moving the side buttons off screen.
    const offset = cos(a) * rx;
    const adjusted = Math.sign(offset) * max(abs(offset), min(40, rx * 0.45));
    const endX = x + adjusted;
    const endY = y + Math.sign(sin(a)) * sqrt(max(0, 1 - (adjusted / max(1, rx)) ** 2)) * ry;
    const ease = Q(flat);
    const surge = sin(ease * PI);
    const dx = mix(startX, endX, ease) + surge * sin(a) * w * 0.047;
    const dy = mix(startY, endY, ease) - surge * cos(a) * baseHeight * 0.107;
    const sc = mix(0.86 + 0.15 * (0.54 * s + 0.73 * c), 1, ease);
    b.style.transform =
      "translate3d(" +
      dx.toFixed(2) +
      "px," +
      dy.toFixed(2) +
      "px,0) translate(-50%,-50%) scale(" +
      sc.toFixed(3) +
      ")";
    b.style.opacity = String(mix(w < 675 ? 0 : 0.56 + 0.11 * s, 1, show));
    label.style.maxWidth = show * (abs(cos(a)) > 0.97 ? min(92, 2 * (x - rx) - 38) : 92) + "px";
    label.style.opacity = String(show);
    label.style.marginInlineStart = show * 5 + "px";
  }
}
function refreshBoardGeometry() {
  orbitBox = boardGeometry();
  const { x, y, rx, ry, radius } = orbitBox;
  satellites.hidden = view !== "home" && view !== "list";
  scene.dataset.view = view;
  const outline = $(".orbitTrace");
  outline.style.cssText =
    "left:" + (x - rx) + "px;top:" + (y - ry) + "px;width:" + 2 * rx + "px;height:" + 2 * ry + "px";
  const size = radius * 2.12;
  if (view === "list") {
    target.style.cssText =
      "left:" + (x - size / 2) + "px;top:" + (y - size / 2) + "px;width:" + size + "px;height:" + size + "px";
  } else target.removeAttribute("style");
}
