// Forum topics and Live share a multilingual index of work titles.
const liveContent = __LIVE_CONTENT__;
const catalogFor = liveCatalog(topicMeta, liveContent.zh.movies.length, sections);
const searchIndex = createLiveSearch(catalogFor(null), liveContent);
// Live has two screens. A board supplies invitations. A single invitation owns the conversation.
const privateLive = (() => {
  const content = liveContent;
  const heading = $(".liveHeading"),
    privacy = $(".privateMode");
  const lobby = $(".liveLobby"),
    cloud = $(".liveCloud"),
    pager = $(".liveTurn");
  const conversation = $(".directRoom"),
    title = $(".roomTitle"),
    log = $(".chatLog"),
    composer = $(".messageBox");
  const liveBack = $(".back"),
    active = () => view === "lobby" || view === "room";
  const data = () => content[locale];
  let catalog = [],
    page = null;
  const scopeLabel = () => (board === null ? msg("topics") : boardName(board));
  let origin = "list",
    board = null,
    invitations = [],
    selected = null,
    initialRect,
    transition;
  let orbit = 0,
    hovering = false,
    idleUntil = 0,
    touch = null,
    blockTapUntil = 0;
  let messages = [];
  let speakerSide = 0;
  const side = () => (view === "room" ? (monitor ? 1 : speakerSide) : 0);
  const motion = () => !reduce.matches;
  Object.assign(shapes, {
    previous: "M15 5 8 12l7 7",
    next: "m9 5 7 7-7 7",
    attach: "M12 4v16M4 12h16",
    soundOn: "M3 9h4l5-4v14l-5-4H3Zm12.5 0a5 5 0 0 1 0 6M18 5a10 10 0 0 1 0 14",
    soundOff: "M3 9h4l5-4v14l-5-4H3Zm13 1 5 5m-5 0 5-5",
  });
  const previousPage = button(pager, "pageArrow", "previous", "", () => turnPage(-1));
  const pageStatus = el(pager, "span", "pageStatus");
  pageStatus.setAttribute("role", "status");
  pageStatus.setAttribute("aria-live", "polite");
  pageStatus.setAttribute("aria-atomic", "true");
  const pageNumber = el(pageStatus, "b");
  el(pageStatus, "span", "pageSeparator", "/");
  const pageTotal = el(pageStatus, "span");
  const nextPage = button(pager, "pageArrow", "next", "", () => turnPage(1));

  __INVITATIONS__;
  __LIVE_SEARCH_UI__;
  function syncControls() {
    previousPage.setAttribute("aria-label", msg("prevPage"));
    nextPage.setAttribute("aria-label", msg("nextPage"));
    pager.hidden = view !== "lobby" || searchActive || !page || page.pages <= 1;
    if (!page) return;
    pageNumber.textContent = String(page.index + 1);
    pageTotal.textContent = String(page.pages);
  }

  function turnPage(direction) {
    if (view !== "lobby" || searchActive || !page || page.pages < 2) return;
    const current = livePage(catalog, w, page.offset, direction);
    if (cloud.contains(document.activeElement)) {
      (direction > 0 ? nextPage : previousPage).focus({ preventScroll: true });
    }
    // Cut over atomically. A short, non-interactive afterimage leaves as a
    // single group so rapid taps cannot reopen a room from a previous page.
    clearDeparture();
    if (motion()) {
      const layer = cloud.cloneNode(false);
      layer.append(...cloud.children);
      layer.classList.add("departing");
      layer.inert = true;
      layer.setAttribute("aria-hidden", "true");
      lobby.insertBefore(layer, cloud);
      const animation = layer.animate(
        [
          { opacity: 0.8, translate: "0 0", scale: "1", filter: "blur(0)" },
          {
            opacity: 0,
            translate: -direction * min(145, w * 0.22) + "px 0",
            scale: ".87",
            filter: "blur(4px)",
          },
        ],
        { duration: 270, easing: "cubic-bezier(.55,0,.84,.42)", fill: "forwards" },
      );
      animation.onfinish = () => layer.remove();
    }
    renderPage(current);
    idleUntil = now() + 1.4;
    drawOrbit(now(), 0);
    if (motion()) {
      cloud.animate(
        [
          {
            opacity: 0,
            translate: direction * min(145, w * 0.22) + "px 0",
            scale: ".87",
            filter: "blur(4px)",
          },
          { opacity: 1, translate: "0 0", scale: "1", filter: "blur(0)" },
        ],
        { duration: 435, delay: 120, fill: "backwards", easing: "cubic-bezier(.17,.8,.2,1)" },
      );
    }
    pulse(12);
  }
  function clearDeparture() {
    for (const anim of cloud.getAnimations()) anim.cancel();
    $(".departing", lobby)?.remove();
  }
  lobby.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      turnPage(e.key === "ArrowRight" ? 1 : -1);
    }
  });
  lobby.addEventListener("pointerdown", (e) => {
    if (
      searchActive ||
      searchPanel.contains(e.target) ||
      e.pointerType === "mouse" ||
      pager.contains(e.target) ||
      page?.pages <= 1
    )
      return;
    touch = { x: e.clientX, y: e.clientY, id: e.pointerId };
    pulse();
  });
  lobby.addEventListener("pointercancel", () => {
    touch = null;
  });
  lobby.addEventListener("pointerup", (e) => {
    if (!touch || e.pointerId !== touch.id) return;
    const x = e.clientX - touch.x,
      y = e.clientY - touch.y;
    touch = null;
    if (abs(x) > 32 && abs(x) > abs(y) * 1.25) {
      blockTapUntil = now() + 0.42;
      turnPage(x < 0 ? 1 : -1);
    }
  });
  const topicName = (entry) => (entry.key ? inviteTitle(entry) : liveSampleTitle(entry, data()));
  const orbitCenter = () => 48 + (baseHeight - 48) * 0.447;
  let fringe = [];
  function renderPage(next) {
    page = next;
    hovering = false;
    touch = null;
    cloud.replaceChildren();
    invitations = page.items.map((entry) => {
      const item = button(cloud, "paper liveName", "", "", () => {
        if (now() < blockTapUntil || view !== "lobby") return;
        if (entry.key) chooseOffer(entry, item);
        else join(entry, anchorCenter(item));
      });
      item.addEventListener("pointerenter", (e) => {
        if (e.pointerType === "mouse") hovering = true;
      });
      item.addEventListener("pointerleave", () => {
        hovering = false;
        pulse(8);
      });
      const face = el(item, "span", "details");
      const label = el(face, "span", "name", topicName(entry));
      item.title = label.textContent;
      if (entry.key) {
        item.classList.add("openInvitation");
        const row = el(face, "span", "availableNow");
        el(row, "i", "liveIcon");
        el(row, "span", "", "Live");
      } else {
        const cv = el(face, "canvas", "pwave");
        cv.setAttribute("aria-hidden", "true");
        wave(cv, entry.clip + "0", -1, true);
      }
      return { entry, item, label };
    });
    fringe = Array.from({ length: page.size === 6 ? 8 : 12 }, (_, i) =>
      makeEcho(cloud, (i % 8) + "-0", i, i),
    );
    syncControls();
  }
  function drawOrbit(sec, dt) {
    if (!page || view !== "lobby") return;
    if (page.size !== livePageSize(w)) {
      const focus = invitations.find((v) => v.item === document.activeElement)?.entry;
      const anchor = focus ? catalog.indexOf(focus) : page.offset;
      clearDeparture();
      renderPage(livePage(catalog, w, anchor));
      if (focus) invitations.find((v) => v.entry === focus)?.item.focus({ preventScroll: true });
    }
    if (searchActive) return;
    if (motion() && !touch && !hovering && sec > idleUntil && !cloud.contains(document.activeElement)) {
      orbit = (orbit + (dt * cfg.turn * TAU) / 39) % TAU;
    }
    const h = baseHeight,
      small = w < 630;
    const cardW = page.size === 12 ? min(177, w * 0.134) : small ? min(146, w * 0.286) : min(180, w * 0.193);
    const cardH = small ? clamp(w * 0.14, 54, 65) : h < 570 ? 56 : clamp(w * 0.075, 64, 72);
    const rx = min(490, w * 0.354, w * 0.5 - cardW * 0.563 - 6);
    const center = orbitCenter();
    const ry = min(
      (h - 48) * 0.342,
      h - center - cardH * 0.62 - (page.pages > 1 ? max(96, h * 0.07 + 57) : 42),
    );
    for (const [i, { item }] of invitations.entries()) {
      const a = (TAU * i) / invitations.length - orbit - PI * 0.5;
      const x = cos(a),
        y = sin(a),
        near = y * 0.7 + x * 0.6;
      const X = w * 0.5 + rx * x - w * 0.018 * y + px * (2 + near * 1.5);
      const Y = center + ry * y - x * min(h * 0.05, w * 0.03) + py * (2 + near * 1.5);
      const scale = (1 + y * 0.083 + x * 0.092) * (page.size === 12 ? clamp((h - 48) / 560, 0.83, 1) : 1);
      item.style.width = cardW + "px";
      item.style.height = cardH + "px";
      poseCard(item, X, Y, cardW, cardH, scale, x, y);
      item.style.opacity = String(0.929 + 0.071 * near);
      item.style.zIndex = String(17 + round(near * 6));
    }
    for (const [i, disc] of fringe.entries()) {
      const a = orbit * 0.63 + (TAU * (i + 0.34)) / fringe.length;
      const x = cos(a),
        y = sin(a),
        z = 0.74 * x + 0.5 * y;
      const X = w * (0.5 + 0.495 * x - 0.026 * y);
      const Y = h * (0.45 + 0.552 * y - 0.094 * x);
      const sc = (small ? 0.51 : clamp(w / 1340, 0.61, 0.94)) * (1 + 0.28 * z);
      disc.style.opacity = String((0.36 + 0.13 * z) * clamp((h - 33 - Y) / 65) * clamp(Y / 52));
      disc.style.transform =
        "translate3d(" +
        (X - 44.5).toFixed(1) +
        "px," +
        (Y - 44.5).toFixed(1) +
        "px,0) perspective(680px) rotateX(26deg) rotateY(" +
        (-17 + 13 * x).toFixed(1) +
        "deg) skewX(-10deg) scale(" +
        sc.toFixed(3) +
        ")";
    }
  }
  function beginTravel(seconds) {
    transition = motion() ? { started: now(), duration: seconds, x: cx, y: cy, radius: rad } : null;
  }
  function camera(sec, x, y, radius) {
    if (view === "lobby") {
      x = w * 0.5;
      y = searchActive ? min((baseHeight + searchHeight - 23) * 0.5, baseHeight * 0.695) : orbitCenter();
      radius = min(
        searchActive ? w * 0.174 : w >= 400 && w < 605 ? w * 0.13 : w * 0.119,
        baseHeight * (searchActive ? 0.142 : 0.164),
        125,
      );
    } else if (view === "room") {
      x = w * 0.5;
      y = clamp(baseHeight * 0.17, 91, 135);
      radius = clamp(baseHeight * 0.072, 37, 58);
    }
    if (!transition || reduce.matches) return { x, y, radius, stretch: 0 };
    const u = clamp((sec - transition.started) / transition.duration),
      v = Q(u);
    const k = sin(u * PI) ** 2;
    const pose = {
      x: mix(transition.x, x, v) + k * (view === "room" ? -0.04 : 0.045) * min(w, 720),
      y: mix(transition.y, y, v) - k * 19,
      radius: mix(transition.radius, radius, v) * (1 + 0.068 * k),
      stretch: k * (view === "room" ? 0.14 : 0.25),
    };
    if (u === 1) transition = null;
    return pose;
  }
  function layout() {
    if (mine) pinMain.disabled = !matched || view === "editor";
    if (!active()) return;
    if (view === "lobby") drawOrbit(now(), 0);
    else {
      conversation.style.setProperty(
        "--conversation-top",
        clamp(baseHeight * 0.17, 91, 135) + clamp(baseHeight * 0.072, 37, 58) * 1.46 + 21 + "px",
      );
      messages.forEach((row) => paintMessage(row, true));
    }
  }
  function anchorCenter(el) {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.5 };
  }
  function travel(el, from, ms) {
    if (!motion()) return;
    const dest = anchorCenter(el);
    el.animate(
      [
        { translate: from.x - dest.x + "px " + (from.y - dest.y) + "px", opacity: 0.74 },
        { translate: "0px 0px", opacity: 1 },
      ],
      { duration: ms, easing: "cubic-bezier(.22,.78,.19,1)" },
    );
  }
  function showLobby() {
    view = "lobby";
    cloudLobby?.load();
    beginTravel(0.92);
    hoverReset();
    const anchor = !searchActive && selected && !selected.key ? selected : null;
    catalog = scopeCatalog();
    const index = anchor ? catalog.indexOf(anchor) : -1;
    renderPage(livePage(catalog, w, index >= 0 ? index : page?.offset || 0));
    selected = null;
    idleUntil = now() + 3.25;
    conversation.hidden = true;
    lobby.hidden = false;
    lobby.inert = false;
    searchPanel.hidden = false;
    localize();
    measure();
    drawOrbit(now(), 0);
    if (motion() && !searchActive) {
      for (const [i, inv] of invitations.entries()) {
        inv.item.animate(
          [
            { opacity: 0, scale: 0.68, translate: "0 13px" },
            { opacity: 1, scale: 1, translate: "0 0" },
          ],
          {
            duration: 550,
            delay: 125 + (i % 6) * 52,
            easing: "cubic-bezier(.19,.78,.19,1)",
            fill: "backwards",
          },
        );
      }
      enter(pager, 8, 310, 380);
    }
    pulse(80);
  }
  function hoverReset() {
    hovering = false;
    touch = null;
    hovered = -1;
    clearDeparture();
    blockTapUntil = 0;
  }
  function open(source, which) {
    if (view !== "thread" && view !== "list" && view !== "home") return;
    const from = anchorCenter(source);
    origin = view;
    board = which;
    initialRect = source;
    halt();
    flightStart = -30;
    flat = flyFrom = 1;
    deck.hidden = header.hidden = pane.hidden = target.hidden = aside.hidden = landing.hidden = true;
    $(".navRight").hidden = true;
    $(".navigation").classList.add("inPrivate");
    heading.hidden = back.hidden = false;
    orbit = 0;
    page = null;
    showLobby();
    if (localMode) window.scrollTo({ top: 0, behavior: "instant" });
    travel(heading, from, 810);
    lobby.focus({ preventScroll: true });
  }
  function backFromLive() {
    if (view === "room") {
      const old = selected;
      if (selected.key && selected.key === mine?.key) cancelInvitation();
      disposeConversation();
      showLobby();
      const inv = invitations.find((row) => row.entry === old);
      if (searchActive) {
        const previous = $$(".resultItem", resultList).find((item) => item.dataset.result === entryKey(old));
        (previous || lobby).focus({ preventScroll: true });
      } else if (inv && !inv.item.hidden && liveBack.matches(":focus-visible"))
        inv.item.focus({ preventScroll: true });
      return;
    }
    if (view !== "lobby") return;
    const from = anchorCenter(heading);
    beginTravel(0.85);
    lobby.hidden = privacy.hidden = heading.hidden = true;
    $(".navigation").classList.remove("inPrivate");
    $(".navRight").hidden = false;
    cloud.replaceChildren();
    invitations = [];
    catalog = [];
    page = null;
    hoverReset();
    if (origin === "thread") showGroup(false);
    else if (origin === "home") returnHome();
    else toList();
    syncPin();
    const dest =
      origin === "thread"
        ? $(".liveLink", body)
        : origin === "home"
          ? landing
          : initialRect === pin
            ? boardLiveLink
            : initialRect;
    if (dest && dest.isConnected) {
      if (document.activeElement === liveBack || document.activeElement === document.body)
        dest.focus({ preventScroll: true });
      travel(dest, from, 560);
    }
    liveBack.removeAttribute("aria-label");
    board = null;
    initialRect = null;
  }

  // A room has independent microphone, speaker and replay paths. Never use the
  // summed audio to decide which side should receive a message.
  Object.assign(shapes, {
    micOff: "M3 3l18 18M9 5a3 3 0 0 1 6 0v6M9 9v2a3 3 0 0 0 4 3M5 11a7 7 0 0 0 12 5m2-5v1M12 18v3m-3 0h6",
    handset: "M7 3H4Q2 3 3 7c2 7 7 12 14 14q4 1 4-1v-3l-5-3-2 2a17 17 0 0 1-6-6l2-2Z",
  });
  const available =
    localMode &&
    inviteServer &&
    typeof WebSocket !== "undefined" &&
    (!cloudLobby || !!window.RTCPeerConnection) &&
    !!navigator.mediaDevices?.getUserMedia &&
    !!window.AudioWorkletNode;
  const status = el(composer, "div", "callStatus");
  status.setAttribute("role", "status");
  const controls = el(composer, "div", "callControls");
  const micKey = button(controls, "voiceControl", "mic", "", () => {
    micOff = !micOff;
    call?.muteMic(micOff);
    refreshControls();
  });
  const connectKey = button(controls, "connectKey", "handset", "", () => {
    if (call && cloudLobby) backFromLive();
    else if (call) endCall();
    else if (selected.key) startCall();
    else postOffer(selected.board, topicName(selected), selected.subject);
  });
  const earKey = button(controls, "voiceControl", "soundOn", "", () => {
    earOff = !earOff;
    call?.muteEar(earOff);
    if (playbackBus) playbackBus.gain.value = earOff ? 0 : 1;
    if (demoBus) demoBus.gain.value = earOff ? 0 : 1;
    refreshControls();
  });
  const demoKey = button(controls, "demoControl", "replay", "", () => playDemo());
  let call = null,
    callState = "",
    micOff = false,
    earOff = false,
    loadedWorklet,
    playingDemo = false,
    demoBus = null;
  let demoItems = [],
    myRoom = 0,
    sequence = 0,
    nextID = 0;
  const setAccessible = (b, label) => {
    b.setAttribute("aria-label", label);
    b.title = label;
  };
  function refreshControls() {
    titleBtn(micKey, micOff ? "micOff" : "mic", "");
    titleBtn(earKey, earOff ? "soundOff" : "soundOn", "");
    setAccessible(micKey, msg(micOff ? "micEnable" : "micDisable"));
    setAccessible(earKey, msg(earOff ? "earOn" : "earOff"));
    micKey.setAttribute("aria-pressed", String(micOff));
    earKey.setAttribute("aria-pressed", String(earOff));
    micKey.hidden = !available;
    connectKey.hidden = !available || (!selected?.key && !!mine);
    titleBtn(connectKey, "handset", msg(call ? "callEnd" : selected?.key ? "connectPair" : "newLive"));
    connectKey.classList.toggle("hangup", !!call);
    demoKey.hidden = !!call || !!selected?.key;
    setAccessible(demoKey, msg(playingDemo ? "repeatChat" : "examplePair"));
    status.textContent = callState ? msg(callState) : "";
    note.textContent = selected?.key ? msg(cloudLobby ? "relayNote" : "roomNote") : lobbyMessage();
  }
  function localize() {
    syncPin();
    if (view === "lobby" && (mine || offers.length)) refreshOffers();
    if (!active()) return;
    $(".privateMode span").textContent = msg(cloudLobby && selected?.key ? "relayPrivate" : "privateLabel");
    $(".back span").textContent = view === "room" ? msg("leave") : scopeLabel();
    liveBack.setAttribute("aria-label", $(".back span").textContent);
    lobby.setAttribute("aria-label", scopeLabel() + " Live");
    for (const inv of invitations) inv.item.title = inv.label.textContent = topicName(inv.entry);
    syncControls();
    if (view === "lobby") {
      localizeSearch();
      note.textContent = lobbyMessage();
      return;
    }
    title.textContent = topicName(selected);
    conversation.setAttribute("aria-label", msg("privateLabel") + " · " + title.textContent);
    log.setAttribute("aria-label", msg("privateLabel"));
    messages.forEach((row) => {
      row.original = false;
      row.shown = -1;
      paintMessage(row, true);
    });
    refreshControls();
  }
  function join(entry, from) {
    if (view !== "lobby") return;
    clearDeparture();
    selected = entry;
    view = "room";
    myRoom++;
    beginTravel(0.94);
    micOff = false;
    earOff = false;
    callState = entry.key ? "matched" : "";
    lobby.inert = true;
    searchPanel.hidden = true;
    conversation.hidden = false;
    const ticket = myRoom;
    pager.hidden = true;
    localize();
    measure();
    const dest = anchorCenter(title);
    const mid = anchorCenter(scene);
    if (!motion()) lobby.hidden = true;
    else {
      if (!searchActive)
        for (const inv of invitations) {
          const sel = inv.entry === entry || (entry.key && inv.entry.key === entry.key);
          const b = anchorCenter(inv.item);

          for (const anim of inv.item.getAnimations()) anim.cancel();
          if (sel) {
            const x = dest.x - b.x,
              y = dest.y - b.y;
            inv.item.animate(
              [
                { opacity: 1, scale: 1, translate: "0 0" },
                {
                  opacity: 1,
                  scale: 1.055,
                  translate: x * 0.13 + "px " + (y * 0.06 - 9) + "px",
                  offset: 0.2,
                },
                {
                  opacity: 0.91,
                  scale: 0.96,
                  translate: x * 0.71 + "px " + (y * 0.75 - 15) + "px",
                  offset: 0.64,
                },
                { opacity: 0, scale: 0.83, translate: x + "px " + y + "px" },
              ],
              { duration: 690, easing: "cubic-bezier(.39,.12,.15,1)", fill: "forwards" },
            );
          } else {
            inv.item.animate(
              [
                { opacity: 1, scale: 1 },
                {
                  opacity: 0,
                  scale: 0.86,
                  translate: (b.x - mid.x) * 0.23 + "px " + (b.y - mid.y) * 0.27 + "px",
                },
              ],
              { duration: 360, fill: "forwards", easing: "cubic-bezier(.34,.18,.16,1)" },
            );
          }
        }
      for (const d of fringe)
        d.animate([{ opacity: 0.38 }, { opacity: 0 }], { duration: 300, fill: "forwards" });
      setTimeout(() => {
        if (ticket === myRoom && view === "room") lobby.hidden = true;
      }, 720);
      title.animate(
        [
          {
            opacity: 0,
            translate: (from.x - dest.x) * 0.12 + "px " + ((from.y - dest.y) * 0.13 + 3) + "px",
            scale: 0.9,
          },
          { opacity: 1, translate: "0 0", scale: 1 },
        ],
        { duration: 370, delay: 355, fill: "backwards", easing: "cubic-bezier(.12,.7,.2,1)" },
      );
      enter(composer, 14, 480, 400);
    }
    if (entry.key || searchActive) (connectKey.hidden ? liveBack : connectKey).focus({ preventScroll: true });
    const ac = context();
    playbackBus = ac.createGain();
    playbackBus.connect(ac.destination);
    // The film selection is the playback gesture. It never opens the microphone.
    if (!entry.key) playDemo(motion() ? 0.87 : 0.04);
    pulse(60);
  }
  function formatClip(index) {
    const { board, id } = selected;
    if (board === 1 || selected.extra) {
      const group = selected.extra ? "extras" : "movies";
      if (index + 1 >= content.zh[group][id].length) return null;
      return {
        id: selected.clip + index,
        source: index % 2 === 1 ? "zh" : "en",
        text: (lang) => content[lang][group][id][index + 1],
      };
    }
    if (index + 2 >= translations.zh[id].length) return null;
    return {
      id: id + "-" + index,
      source: topicMeta[id].audio,
      text: (lang) => translations[lang][id][index + 2],
    };
  }
  function createMessage(owner, at, clip = null) {
    const mine = owner === "mine",
      isBottom = log.scrollHeight - log.clientHeight - log.scrollTop < 44;
    const line = el(log, "div", "directMessage" + (mine ? " outgoing" : ""));
    const bubble = button(line, "audioBubble", "play", "", () => replay(row), msg("play"));
    const meters = el(bubble, "canvas", "voicePeaks");
    meters.setAttribute("aria-hidden", "true");
    const stamp = el(bubble, "time", "", "0:00");
    const transcript = el(line, "div", "messageText");
    const words = el(transcript, "span");
    const flip = button(transcript, "flipText", "", "", () => {
      row.original = !row.original;
      row.shown = -1;
      paintMessage(row, true);
    });
    const row = {
      id: clip?.id || "live-" + ++nextID,
      owner,
      at,
      mine,
      clip,
      line,
      bubble,
      meters,
      stamp,
      transcript,
      words,
      flip,
      bytes: [],
      peaks: [],
      elapsed: 0,
      total: clip ? stats[clip.id][0] : 0,
      finished: false,
      original: false,
      shown: -1,
      painted: -1,
      bytesLength: 0,
    };
    const idx = messages.findIndex((m) => m.at > at);
    if (idx >= 0) {
      log.insertBefore(line, messages[idx].line);
      messages.splice(idx, 0, row);
    } else messages.push(row);
    paintMessage(row, true);
    enter(line, 7, 0, 215);
    if (isBottom || messages.length <= 2) log.scrollTop = log.scrollHeight;
    return row;
  }
  function paintMessage(row, force = false) {
    const currentAudio = activeID === row.id && playing;
    const elapsed = row.finished ? (currentAudio ? duration - position : row.total) : row.elapsed;
    const tick = round((row.finished && !currentAudio ? row.total : elapsed) * 16);
    if (!force && row.painted === tick && row.wasPlaying === currentAudio) return;
    const follow = log.scrollHeight - log.clientHeight - log.scrollTop < 48;
    const justChanged = force || row.wasPlaying !== currentAudio;
    row.painted = tick;
    row.wasPlaying = currentAudio;
    if (justChanged) {
      row.bubble.classList.toggle("growing", !row.finished);
      row.bubble.classList.toggle("speaking", currentAudio);
      row.bubble.disabled = !row.finished;
      row.bubble.setAttribute(
        "aria-label",
        msg(!row.finished ? "receiving" : currentAudio ? "pause" : "play"),
      );
      const picture = row.bubble.querySelector("svg");
      picture.replaceWith(icon(currentAudio ? "pause" : "play"));
      row.transcript.hidden = !row.clip;
    }
    const seconds = row.finished ? row.total : row.elapsed;
    row.stamp.textContent = timeLabel(row.finished ? elapsed : floor(seconds));
    const width = min(147, 31 + Math.sqrt(seconds) * 48);
    row.meters.style.width = width + "px";
    const ctx = pixels(row.meters, width, 24),
      bars = Math.floor(width / 4);
    ctx.lineCap = "round";
    ctx.lineWidth = 2;
    const encoded = stats[row.id]?.[1];
    const fraction = row.finished ? 1 : row.total ? clamp(seconds / row.total) : 1;
    for (let i = 0; i < bars; i++) {
      const f = (i + 0.5) / bars;
      let energy = encoded
        ? (encoded.charCodeAt(Math.floor(f * fraction * (encoded.length - 1))) - 65) / 25
        : row.peaks[Math.floor(f * row.peaks.length)] || 0;
      const size = max(0.9, energy * 10.4);
      ctx.strokeStyle = row.mine ? "#fff" : "#1f354e";
      ctx.globalAlpha = currentAudio ? (f < position / duration ? 0.98 : 0.32) : 0.73;
      ctx.beginPath();
      ctx.moveTo(2 + i * 4, 12 - size);
      ctx.lineTo(2 + i * 4, 12 + size);
      ctx.stroke();
    }
    if (row.clip) {
      const language = row.original ? row.clip.source : locale;
      const text = row.clip.text(language);
      const glyphs = Array.from(text);
      const count = row.finished
        ? glyphs.length
        : Math.min(glyphs.length, Math.floor((fraction * (glyphs.length + 2)) / 3) * 3);
      if (force || row.shown !== count) {
        row.words.textContent = glyphs.slice(0, count).join("") + (row.finished ? "" : "…");
        row.words.lang = languages[language].tag;
        row.flip.hidden = locale === row.clip.source || !row.finished;
        row.flip.textContent = msg(row.original ? "translation" : "original");
        row.shown = count;
      }
    }
    if (follow) log.scrollTop = log.scrollHeight;
  }
  function finishBubble(row) {
    row.finished = true;
    row.elapsed = row.total;
    paintMessage(row, true);
  }
  function replay(row) {
    if (!row.finished) return;
    if (playingDemo) {
      for (const d of demoItems) if (d.row && !d.row.finished) finishBubble(d.row);
      stopDemo();
      refreshControls();
    }
    speakerSide = row.mine ? 1 : -1;
    toggleClip(row.id, row.bubble);
    pulse(row.total + 3);
  }
  function resetLog() {
    stopAudio();
    for (const row of messages) {
      if (!row.clip) {
        files.delete(row.id);
        delete stats[row.id];
      }
      row.bytes.length = 0;
    }
    messages = [];
    log.replaceChildren();
  }
  function stopDemo() {
    sequence++;
    for (const d of demoItems) {
      try {
        d.node.stop();
        d.node.disconnect();
      } catch {}
    }
    demoItems = [];
    demoBus?.disconnect();
    demoBus = null;
    playingDemo = false;
  }
  async function playDemo(delay = 0.08) {
    if (view !== "room" || call || selected.key) return;
    stopDemo();
    resetLog();
    callState = "";
    playingDemo = true;
    refreshControls();
    const ticket = sequence;
    const ac = context();
    const clips = (selected.board === 1 ? [0, 1, 2, 3] : [0, 1, 2]).map(formatClip).filter(Boolean);
    try {
      const buffers = await Promise.all(clips.map(({ id }) => decoded(id)));
      if (ticket !== sequence) return;
      demoBus = ac.createGain();
      demoBus.gain.value = earOff ? 0 : 1;
      demoBus.connect(ac.destination);
      let when = ac.currentTime + delay;
      demoItems = buffers.map((b, i) => {
        const source = ac.createBufferSource();
        source.buffer = b;
        source.connect(demoBus);
        const start = when;
        source.start(start);
        // Each track has its own start and end. A new arrival never stops another speaker.
        when += b.duration - min(0.68, b.duration * 0.17);
        return {
          clip: clips[i],
          owner: i % 2 === 1 ? "mine" : "other",
          start,
          duration: b.duration,
          buf: b,
          node: source,
          row: null,
          done: false,
        };
      });
      pulse(when - ac.currentTime + 2);
    } catch {
      if (ticket === sequence) {
        stopDemo();
        note.textContent = msg("muted");
      }
    }
  }
  function demoFrame() {
    if (!playingDemo || !demoItems.length) return;
    let l = 0,
      r = 0;
    for (const d of demoItems) {
      const elapsed = actx.currentTime - d.start;
      if (elapsed < 0 || d.done) continue;
      if (!d.row) d.row = createMessage(d.owner, d.start * 1000, d.clip);
      const row = d.row;
      row.total = d.duration;
      row.elapsed = elapsed;
      if (elapsed >= d.duration) {
        d.done = true;
        finishBubble(row);
        continue;
      }
      const pcm = d.buf.getChannelData(0),
        start = floor(elapsed * d.buf.sampleRate);
      let sum = 0;
      for (let i = start; i < min(start + 384, pcm.length); i++) sum += pcm[i] * pcm[i];
      const level = min(1, sqrt(sum / 384) * 8);
      if (row.mine) r += level;
      else l += level;
      paintMessage(row);
    }
    react(l, r);
    if (demoItems.every((i) => i.done)) {
      stopDemo();
      refreshControls();
    }
  }
  function react(left, right) {
    if (playing) return;
    speakerSide = (right - left) / max(0.01, left + right);
    const a = min(1, max(left, right));
    amp = mix(amp, a, 0.45);
    gain = mix(gain, a > 0.03 ? 1 : 0, 0.18);
    bass = mix(bass, a * 0.72, 0.24);
    topBand = mix(topBand, a * 0.4, 0.35);
  }

  function worklet() {
    if (!loadedWorklet) {
      const url = URL.createObjectURL(new Blob([__CAPTURE__], { type: "text/javascript" }));
      loadedWorklet = actx.audioWorklet.addModule(url).finally(() => URL.revokeObjectURL(url));
    }
    return loadedWorklet;
  }
  function collect(row, block, rms, rate) {
    // Live sound stays at the native rate. Only the local replay copy is downsampled.
    const step = max(1, floor(rate / 16000));
    const samples = new Float32Array(Math.floor(block.length / step));
    for (let i = 0; i < samples.length; i++) {
      let x = 0;
      for (let n = 0; n < step; n++) x += block[i * step + n];
      samples[i] = x / step;
    }
    row.sampleRate = samples.length * 50;
    row.bytes.push(samples);
    row.bytesLength += samples.length;
    row.elapsed = row.bytesLength / row.sampleRate;
    row.peaks.push(min(1, Math.pow(rms * 7, 0.69)));
    pulse(2);
  }
  function finishLocal(row) {
    if (row.finished || !row.bytesLength) return;
    const output = actx.createBuffer(1, row.bytesLength, row.sampleRate);
    let offset = 0;
    for (const part of row.bytes) {
      output.copyToChannel(part, 0, offset);
      offset += part.length;
    }
    row.bytes = [];
    row.peaks = [];
    files.set(row.id, output);
    stats[row.id] = profile(output);
    row.total = output.duration;
    finishBubble(row);
  }
  function startCall() {
    if (view !== "room" || !available || call) return;
    stopDemo();
    resetLog();
    callState = cloudLobby ? "checkingRelay" : "permission";
    const ticket = myRoom;
    const entry = selected;
    call = createDuplex({
      ctx: context(),
      worklet,
      subject: entry.subject,
      prepareRelay: cloudLobby ? () => cloudLobby.relay(entry) : undefined,
      connect: cloudLobby ? (options) => connectCloudPair(backend, entry.first, options) : connectLocalPair,
      micMuted: micOff,
      earMuted: earOff,
      notify(status) {
        if (ticket !== myRoom) return;
        callState = status;
        if (["ended", "pairError", "noMic", "relayLimit", "relayUnavailable"].includes(status)) call = null;
        if (cloudLobby && status === "ended" && view === "room") {
          backFromLive();
          return;
        }
        refreshControls();
        pulse(8);
      },
      onMessage: (owner, at) => createMessage(owner, at),
      updateMessage: collect,
      finishMessage: finishLocal,
    });
    refreshControls();
    call.start();
  }
  function endCall() {
    call?.close();
    call = null;
    callState = "ended";
    refreshControls();
    pulse();
  }
  function disposeConversation() {
    myRoom++;
    stopDemo();
    call?.close();
    call = null;
    halt();
    resetLog();
    callState = "";
    speakerSide = 0;
    playbackBus?.disconnect();
    playbackBus = null;
    for (const inv of invitations) for (const animation of inv.item.getAnimations()) animation.cancel();
    conversation.hidden = true;
  }
  function suspend() {
    if (view !== "room") return;
    // Browser backgrounding must not advance an unheard demonstration.
    if (playingDemo) {
      for (const item of demoItems) if (item.row && !item.row.finished) finishBubble(item.row);
      stopDemo();
      refreshControls();
    }
  }
  window.addEventListener("pagehide", () => {
    if (view === "room") disposeConversation();
  });
  function frame(sec, dt) {
    if (view === "lobby") drawOrbit(sec, dt);
    if (view !== "room") return;
    if (playingDemo) demoFrame();
    if (call) react(call.levels.other, call.levels.mine);
    for (const row of messages)
      if ((!row.finished && !row.clip) || row.id === activeID || row.wasPlaying) paintMessage(row);
  }
  function needsFrame() {
    return view === "room" && (playingDemo || !!call);
  }
  return {
    active,
    offersChanged: cloudLobby?.changed,
    open,
    layout,
    syncPin,
    localize,
    back: backFromLive,
    camera,
    frame,
    side,
    suspend,
    needsFrame,
  };
})();
