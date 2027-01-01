// Forum topics and Live share a multilingual index of work titles.
const liveContent = __LIVE_CONTENT__;
const catalogFor = liveCatalog(topicMeta, liveContent.zh.movies.length, sections);
const searchIndex = createLiveSearch(catalogFor(null), liveContent);
// Live has two screens. A board supplies invitations. A single invitation owns the conversation.
const privateLive = (() => {
  const content = liveContent;
  const heading = $(".liveHeading"),
    postsButton = $(".toPosts", heading),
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
  let board = null,
    invitations = [],
    selected = null,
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
    syncStartTopic();
    if (view === "lobby") note.textContent = lobbyMessage();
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
    movePage(current, direction);
  }
  function movePage(current, direction) {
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
  let orbitTop = 96;
  const orbitCenter = () => orbitTop + (baseHeight - orbitTop) * 0.447;
  const lobbyRadius = () => min(w >= 400 && w < 605 ? w * 0.13 : w * 0.119, baseHeight * 0.164, 125);
  const underSphere = () => min(baseHeight - 92, orbitCenter() + lobbyRadius() * 1.42 + 49);
  let fringe = [], echoOrbit = 0;
  function renderPage(next) {
    page = next;
    hovering = false;
    touch = null;
    cloud.replaceChildren();
    invitations = page.items.map((entry) => {
      const own = isMine(entry);
      const item = own
        ? el(cloud, "div", "paper liveName myInvitation")
        : button(cloud, "paper liveName openInvitation", "", "", () => {
            if (now() >= blockTapUntil && view === "lobby") chooseOffer(entry, item);
          });
      item.addEventListener("pointerenter", (e) => {
        if (!own && e.pointerType === "mouse") hovering = true;
      });
      item.addEventListener("pointerleave", () => {
        hovering = false;
        pulse(8);
      });
      const face = el(item, "span", "details");
      const label = el(face, "span", "name", topicName(entry));
      item.title = label.textContent;
      const row = el(face, "span", "availableNow");
      el(row, "i", "liveIcon");
      const caption = el(row, "span", "", own ? waitingLabel() : "Live");
      return { entry, item, label, caption };
    });
    // The outer waveforms are decorative. Keep them drifting even in an empty lobby.
    fringe = Array.from({ length: page.size === 6 ? 8 : 12 }, (_, i) => makeEcho(cloud, i, i));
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
    if (motion()) {
      echoOrbit = (echoOrbit + (dt * cfg.turn * TAU) / 53) % TAU;
      if (!touch && !hovering && sec > idleUntil && !cloud.contains(document.activeElement)) {
        orbit = (orbit + (dt * cfg.turn * TAU) / 39) % TAU;
      }
    }
    const h = baseHeight,
      small = w < 630,
      sparse = invitations.length <= 2;
    const cardW = sparse ? min(205, w * 0.357)
      : page.size === 12 ? min(177, w * 0.134) : small ? min(146, w * 0.286) : min(180, w * 0.193);
    const cardH = small ? clamp(w * 0.14, 58, 65) : h < 570 ? 56 : clamp(w * 0.075, 64, 72);
    const rx = min(sparse ? 405 : 490, w * 0.354, w * 0.5 - cardW * 0.6 - 9);
    const center = orbitCenter();
    const ry = min(
      (h - orbitTop) * 0.342,
      center - orbitTop - cardH * 0.55 - 8,
      h - center - cardH * 0.62 - (page.pages > 1 ? max(96, h * 0.07 + 57) : 42),
    );
    for (const [i, { item }] of invitations.entries()) {
      const a = (TAU * i) / invitations.length - orbit - PI * (sparse ? 0.27 : 0.5);
      const x = cos(a),
        y = sin(a),
        near = y * 0.7 + x * 0.6;
      const X = w * 0.5 + rx * x - w * 0.018 * y + px * (2 + near * 1.5);
      const Y = center + ry * y - x * min(h * 0.05, w * 0.03) + py * (2 + near * 1.5);
      const scale = (1 + y * 0.083 + x * 0.092) * (page.size === 12 ? clamp((h - orbitTop) / 520, 0.83, 1) : 1);
      item.style.width = cardW + "px";
      item.style.height = cardH + "px";
      poseCard(item, X, Y, cardW, cardH, scale, x, y);
      item.style.opacity = String(0.929 + 0.071 * near);
      item.style.zIndex = String(17 + round(near * 6));
    }
    const haloW = min(w * 0.45, 640), haloH = (h - orbitTop) * 0.445;
    const control = !page.items.length ? underSphere() : page.pages > 1 ? h - 64 : null;
    for (const [i, disc] of fringe.entries()) {
      const a = echoOrbit + (TAU * (i + 0.34)) / fringe.length;
      const x = cos(a),
        y = sin(a),
        z = 0.74 * x + 0.5 * y;
      const depth = i % 2 ? 0.83 : 1;
      const X = w * 0.5 + haloW * (x - 0.06 * y) * depth + px * (9 + 6 * z);
      const Y = center + haloH * (y - 0.17 * x) * depth + py * (8 + 5 * z);
      const sc = (small ? 0.55 : clamp(w / 1210, 0.65, 0.95)) * (1 + 0.27 * z);
      const edge = clamp((h - 24 - Y) / 62) * clamp((Y - orbitTop) / 50);
      const fade = control === null ? 1 : clamp((Math.hypot(X - w / 2, Y - control) - 70) / 62);
      disc.style.opacity = String((sparse ? 0.59 + 0.19 * z : 0.32 + 0.12 * z) * edge * fade);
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
      radius = searchActive ? min(w * 0.174, baseHeight * 0.142, 125) : lobbyRadius();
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
    if (mine) syncPinAction();
    if (!active()) return;
    if (view === "lobby") {
      const lastControl = personalBudget.hidden ? boardStrip : personalBudget;
      orbitTop = searchPanel.offsetTop + lastControl.offsetTop + lastControl.offsetHeight + 4;
      startActions.style.top = underSphere() + "px";
      drawOrbit(now(), 0);
    } else {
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
  function showLobby(offset = page?.offset ?? 0) {
    view = "lobby";
    cloudLobby?.load();
    beginTravel(0.92);
    hoverReset();
    catalog = scopeCatalog();
    renderPage(livePage(catalog, w, offset));
    selected = null;
    idleUntil = now() + 0.5;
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
  function position() {
    return { board, offset: page?.offset ?? 0, orbit, resultsTop: resultList.scrollTop };
  }
  function open(source, which, saved = null) {
    if (view !== "thread" && view !== "list" && view !== "home") return;
    const from = anchorCenter(source);
    if (!saved) rememberView();
    board = which;
    halt();
    flightStart = -30;
    flat = flyFrom = 1;
    deck.hidden = header.hidden = pane.hidden = target.hidden = aside.hidden = landing.hidden = true;
    $(".navRight").hidden = true;
    $(".navigation").classList.add("inPrivate");
    heading.hidden = back.hidden = false;
    orbit = saved?.orbit ?? 0;
    showLobby(saved?.offset ?? 0);
    if (searchActive) resultList.scrollTop = saved?.resultsTop ?? 0;
    if (localMode) window.scrollTo({ top: 0, behavior: "instant" });
    travel(heading, from, 810);
    lobby.focus({ preventScroll: true });
  }
  postsButton.addEventListener("click", browsePosts);
  function leaveRoom() {
    if (view !== "room") return;
    const old = selected;
    const talked = !!cloudLobby && messages.some(row => row.mine) && messages.some(row => !row.mine);
    if (selected.key && selected.key === mine?.key) cancelInvitation();
    disposeConversation();
    showLobby();
    if (talked) inviteAfterUse();
    const inv = invitations.find((row) => row.entry === old);
    if (searchActive) {
      const previous = $$(".resultItem", resultList).find((item) => item.dataset.result === entryKey(old));
      (previous || lobby).focus({ preventScroll: true });
    } else if (inv && !inv.item.hidden && liveBack.matches(":focus-visible"))
      inv.item.focus({ preventScroll: true });
  }
  function closeLobby(destination) {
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
    showSavedView(destination);
    syncPin();
    const dest =
      view === "thread"
        ? $(".liveLink", body)
        : view === "home" ? landing : boardLiveLink;
    if (dest && dest.isConnected) {
      if ([liveBack, postsButton, document.body].includes(document.activeElement))
        dest.focus({ preventScroll: true });
      if (dest !== landing) travel(dest, from, 560);
    }
    liveBack.removeAttribute("aria-label");
    board = null;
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
  const pairReady = el(conversation, "div", "pairReady");
  pairReady.hidden = true;
  pairReady.tabIndex = -1;
  pairReady.setAttribute("role", "status");
  const pairVoices = el(pairReady, "div", "pairVoices");
  pairVoices.setAttribute("aria-hidden", "true");
  for (const levels of [[4, 10, 20, 13, 8, 4], [4, 8, 13, 20, 10, 4]]) {
    const wave = el(pairVoices, "span");
    for (const height of levels) el(wave, "i").style.height = height + "px";
  }
  const pairHeading = el(pairReady, "strong"), pairPrompt = el(pairReady, "span");
  const controls = el(composer, "div", "callControls");
  const micKey = button(controls, "voiceControl", "mic", "", () => {
    micOff = !micOff;
    call?.muteMic(micOff);
    refreshControls();
  });
  const connectKey = button(controls, "connectKey", "handset", "", () => {
    if (call && cloudLobby) leaveRoom();
    else if (call) endCall();
    else if (selected?.key) startCall();
  });
  const earKey = button(controls, "voiceControl", "soundOn", "", () => {
    earOff = !earOff;
    call?.muteEar(earOff);
    if (playbackBus) playbackBus.gain.value = earOff ? 0 : 1;
    refreshControls();
  });
  const nextMatch = button(controls, "nextMatch", "shuffle", "", () => beginRandom(selected));
  let call = null,
    callState = "",
    micOff = false,
    earOff = false,
    loadedWorklet,
    myRoom = 0,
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
    micKey.hidden = earKey.hidden = !available;
    nextMatch.hidden = !selected?.random;
    if (!nextMatch.hidden) {
      titleBtn(nextMatch, "shuffle", "");
      el(nextMatch, "span", "", msg("nextMatch"));
      setAccessible(nextMatch, msg("nextMatch"));
    }
    connectKey.hidden = !available || (!selected?.key && !!mine);
    titleBtn(connectKey, "handset", msg(call ? "callEnd" : selected?.key ? "connectPair" : "newLive"));
    connectKey.classList.toggle("hangup", !!call);
    pairReady.hidden = !available || !selected?.random || callState !== "matched";
    if (!pairReady.hidden) {
      pairHeading.textContent = msg("matched");
      pairPrompt.textContent = msg("randomReady", msg("connectPair"));
    }
    status.textContent = !available ? msg("noMic") : pairReady.hidden && callState ? msg(callState) : "";
    note.textContent = selected?.key ? msg(cloudLobby ? "relayNote" : "roomNote") : lobbyMessage();
  }
  function localize() {
    syncPin();
    if (view === "lobby" && (mine || offers.length)) refreshOffers();
    if (!active()) return;
    $(".privateMode span").textContent = msg(cloudLobby && selected?.key ? "relayPrivate" : "privateLabel");
    postsButton.hidden = view !== "lobby";
    postsButton.textContent = msg("posts");
    heading.setAttribute("aria-label", msg("browse"));
    $(".back span").textContent = msg(view === "room" ? "leave" : "back");
    liveBack.setAttribute("aria-label", $(".back span").textContent);
    for (const inv of invitations) {
      inv.item.title = inv.label.textContent = topicName(inv.entry);
      inv.caption.textContent = isMine(inv.entry) ? waitingLabel() : "Live";
    }
    syncControls();
    if (view === "lobby") {
      localizeSearch();
      note.textContent = lobbyMessage();
      return;
    }
    title.textContent = topicName(selected);
    conversation.setAttribute("aria-label", msg("privateLabel") + " · " + title.textContent);
    log.setAttribute("aria-label", msg("privateLabel"));
    messages.forEach((row) => paintMessage(row, true));
    refreshControls();
  }
  function join(entry, from) {
    if (view !== "lobby" || !entry.key || !entry.subject) return;
    joinedAt = entry.random ? now() : -10;
    clearDeparture();
    selected = entry;
    view = "room";
    myRoom++;
    beginTravel(0.94);
    micOff = false;
    earOff = false;
    callState = "matched";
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
    if (entry.random && !pairReady.hidden) {
      pairReady.focus({ preventScroll: true });
      if (motion()) enter(pairReady, 10, 360, 440);
    } else if (entry.key || searchActive) (connectKey.hidden ? liveBack : connectKey).focus({ preventScroll: true });
    const ac = context();
    playbackBus = ac.createGain();
    playbackBus.connect(ac.destination);
    pulse(60);
  }
  function createMessage(owner, at) {
    const mine = owner === "mine",
      isBottom = log.scrollHeight - log.clientHeight - log.scrollTop < 44;
    const line = el(log, "div", "directMessage" + (mine ? " outgoing" : ""));
    const bubble = button(line, "audioBubble", "play", "", () => replay(row), msg("play"));
    const meters = el(bubble, "canvas", "voicePeaks");
    meters.setAttribute("aria-hidden", "true");
    const stamp = el(bubble, "time", "", "0:00");
    const row = {
      id: "live-" + ++nextID,
      owner,
      at,
      mine,
      line,
      bubble,
      meters,
      stamp,
      bytes: [],
      peaks: [],
      elapsed: 0,
      total: 0,
      finished: false,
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
    if (follow) log.scrollTop = log.scrollHeight;
  }
  function finishBubble(row) {
    row.finished = true;
    row.elapsed = row.total;
    paintMessage(row, true);
  }
  function replay(row) {
    if (!row.finished) return;
    speakerSide = row.mine ? 1 : -1;
    toggleClip(row.id, row.bubble);
    pulse(row.total + 3);
  }
  function resetLog() {
    stopAudio();
    for (const row of messages) {
      files.delete(row.id);
      delete stats[row.id];
      row.bytes.length = 0;
    }
    messages = [];
    log.replaceChildren();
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
          leaveRoom();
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
  window.addEventListener("pagehide", () => {
    if (view === "room") disposeConversation();
  });
  function frame(sec, dt) {
    if (view === "lobby") drawOrbit(sec, dt);
    if (view !== "room") return;
    if (call) react(call.levels.other, call.levels.mine);
    for (const row of messages)
      if (!row.finished || row.id === activeID || row.wasPlaying) paintMessage(row);
  }
  // Follow the actual camera so the two streams converge with the sphere
  // as it rises into the room. No capture or simulated voice playback.
  let joinedAt = -10;
  function matchParticles(c, sec) {
    if (!motion()) return;
    const finding = view === "lobby" && seeking() && !searchActive;
    const elapsed = sec - joinedAt;
    if (!finding && !(view === "room" && selected?.random && elapsed < 1.12)) return;
    const q = finding ? 0 : clamp(elapsed / 1.12);
    const radius = rad * (1.25 + sin(sec * 2.3) * 0.075) * (1 - E(q));
    c.save();
    c.translate(cx, cy);
    for (let side = 0; side < 2; side++) {
      const phase = sec * 1.45 + side * PI + E(q) * 1.75;
      c.fillStyle = side ? "#559fff" : "#1a62ce";
      for (let k = 0; k < 125; k++) {
        const u = k / 125, angle = phase - u * 1.36;
        const r = radius + sin(22 * k + sec * 2) * (1 + 6 * u);
        const x = cos(angle) * r;
        const y = (0.8 * sin(angle) - 0.23 * cos(angle)) * r + cos(5 * k) * 4 * u;
        c.globalAlpha = (1 - q) * (1 - u) * 0.87;
        if (k === 0) {
          c.beginPath();
          c.arc(x, y, 3.1, 0, TAU);
          c.fill();
        } else c.fillRect(x, y, 1.15, 1.15);
      }
    }
    c.restore();
  }
  function needsFrame() {
    return view === "room" && !!call;
  }
  return {
    active,
    offersChanged: cloudLobby?.changed,
    loadOffers: cloudLobby?.load,
    landingOffers: () => offers.slice(0, 8).map(entry => ({ title: inviteTitle(entry) })),
    open,
    layout,
    syncPin,
    localize,
    position,
    leaveRoom,
    closeLobby,
    camera,
    matchParticles,
    frame,
    side,
    needsFrame,
  };
})();
