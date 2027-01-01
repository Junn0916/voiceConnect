// The invitation belongs to this tab, independently of the current view.
// This socket exchanges titles and room handles only. It never opens the mic.
const localPairs = localMode && document.documentElement.dataset.localPairs === "true" && !!window.WebSocket;
const cloudLobby = forum && !(localPairs && new URLSearchParams(location.search).has("local-live"))
  ? createCloudLobby(liveApi(backend, forum.identify, liveRequests), receiveOffer,
      () => !leavingPage && !document.hidden && (view === "home" || view === "lobby"))
  : null;
const inviteServer = !!cloudLobby || localPairs;
const lobbyMessage = () => {
  if (!inviteServer || offersFailed) return msg("forumUnavailable");
  return mine || searchActive || !catalog.length ? "" : msg("cloudLive");
};
const actions = $(".liveActions"),
  addLive = $(".newLive"),
  newDialog = $(".createLiveDialog");
const pin = $(".waitingCard"),
  pinMain = $(".invitationStatus"),
  cancelWait = $(".cancelWait");
let socket = null,
  offers = [],
  offersReady = false,
  offersFailed = false,
  mine = null,
  matched = null,
  joining = null,
  pendingOffer = null;
let reconnect,
  leavingPage = false;
const baseEntry = (entry) => entry.sample && catalogFor(entry.board).find((e) => e.subject === entry.sample);
const randomScope = id => id == null ? msg("allBoards") : boardName(id);
const seeking = () => !!(mine?.random && !matched) || ["random","next"].includes(pendingOffer?.type);
function inviteTitle(entry) {
  if (entry.random) return [msg("randomMatch"), entry.language && chatName(entry.language),
    entry.board != null && boardName(entry.board)].filter(Boolean).join(" · ");
  const base = baseEntry(entry);
  return base ? topicName(base) : entry.title;
}
const scopeCatalog = () => liveBoardCatalog(board, offers, mine, matched);
const isMine = (entry) => !!mine && entry.key === mine.key;
const waitingLabel = () => msg("myLive") + " · " + msg("waitShort");
function showMyLive() {
  if (matched) return enterMatch(anchorCenter(pin));
  if (!mine || view !== "lobby") return;
  if (searchActive) resetSearch();
  if (board !== mine.board) selectLiveBoard(mine.board);
  if (page?.offset) movePage(livePage(catalog, w), -1);
}
shapes.shuffle = "M3 6h2.3c4.8 0 6.5 12 12 12H21m-3-3 3 3-3 3M3 18h2.3c1.9 0 3.3-1.9 4.7-4.2M14 10c1.1-2.1 2.3-4 4-4h3m-3-3 3 3-3 3";
const startActions = el(lobby, "div", "startActions");
const matchOptions = el(startActions, "div", "matchOptions");
const randomStart = button(matchOptions, "randomStart pill", "shuffle", "", () => {
  if (seeking()) cancelInvitation();
  else beginRandom();
});
const quickOptions = el(actions, "div", "matchOptions compactMatch");
const quickMatch = button(quickOptions, "quickMatch", "shuffle", "", () => beginRandom());
actions.insertBefore(quickOptions, addLive);
__CHAT_LANGUAGE__
const startTopic = button(startActions, "startTopic pill", "", "", () => {
  if (mine) showMyLive();
  else newInvitation();
});
function syncStartTopic() {
  const empty = view === "lobby" && !searchActive && !catalog.length && offersReady && !offersFailed;
  const finding = seeking();
  const canMatch = view === "lobby" && inviteServer && !mine && !pendingOffer && !joining;
  startActions.hidden = !empty;
  startTopic.hidden = !empty || finding;
  startTopic.classList.toggle("secondary", canMatch);
  randomStart.hidden = !empty || (!finding && !canMatch);
  quickMatch.hidden = empty || !canMatch;
  matchOptions.hidden = randomStart.hidden;
  quickOptions.hidden = quickMatch.hidden;
  syncChatChoice(finding);
  const text = msg("randomMatch");
  const scope = randomScope(finding ? (mine || pendingOffer).board : board);
  const label = text + " · " + scope + " · " + chatName(chatLanguage);
  quickMatch.setAttribute("aria-label", text);
  quickMatch.title = label;
  if (!quickMatch.hidden) {
    titleBtn(quickMatch, "shuffle", "");
    el(quickMatch, "span", "", text);
  }
  randomStart.classList.toggle("seeking", finding);
  if (!randomStart.hidden) {
    const chosen = finding && (mine || pendingOffer).language;
    const waiting = msg("matchingNow") + (chosen ? " · " + chatName(chosen) : "");
    titleBtn(randomStart, finding ? "" : "shuffle", finding ? waiting : text);
    if (finding) randomStart.append(icon("cross"));
    randomStart.title = finding ? msg("cancelMatch") : label;
    randomStart.setAttribute("aria-label", finding ? waiting + " · " + msg("cancelMatch") : text);
  }
  addLive.hidden = view !== "lobby" || !!mine || !!pendingOffer || empty || (searchActive && !!$(".makeFromSearch", resultList));
  if (!empty) return;
  if (mine) {
    titleBtn(startTopic, "next", msg(matched ? "joinNow" : "myLive"));
    startTopic.removeAttribute("aria-haspopup");
  } else {
    titleBtn(startTopic, "attach", msg("startTopic"));
    startTopic.setAttribute("aria-haspopup", "dialog");
  }
}
function refreshOffers() {
  if (view === "home") {
    buildDeck();
    lattice(now());
    pulse(10);
    return;
  }
  if (view !== "lobby") return;
  updateBoardActivity();
  const next = scopeCatalog();
  if (searchActive) renderResults(false, next);
  if (
    page &&
    next.length === catalog.length &&
    next.every((entry, i) => entry.key === catalog[i].key && (entry === mine) === (catalog[i] === mine))
  ) {
    syncStartTopic();
    note.textContent = lobbyMessage();
    return;
  }
  const focused = invitations.find((inv) => inv.item === document.activeElement)?.entry;
  catalog = next;
  clearDeparture();
  renderPage(livePage(catalog, w, page?.offset));
  drawOrbit(now(), 0);
  if (focused) {
    const current = invitations.find((inv) => inv.entry.key === focused.key);
    (current?.item || lobby).focus({ preventScroll: true });
  }
  pulse(10);
}
function syncPinAction() {
  pinMain.disabled = view === "editor" || (!matched && active());
}
function syncPin() {
  const current = mine || (seeking() && {random:true, board:pendingOffer.board, language:pendingOffer.language});
  const visible = current && !(view === "room" && selected?.key === current.key);
  root.classList.toggle("hasInvitation", !!visible);
  actions.hidden = !visible && view !== "lobby";
  syncStartTopic();
  pin.hidden = !visible;
  privacy.hidden = view !== "room" || !!visible;
  titleBtn(addLive, "attach", msg("newLive"));
  addLive.setAttribute("aria-label", msg("newLive"));
  if (!visible) return;
  const text = inviteTitle(current);
  const line = matched ? msg("joinNow") : current.random ? msg("matchingNow") : msg("waitShort");
  pin.classList.toggle("ready", !!matched);
  syncPinAction();
  pinMain.title = text + " · " + line;
  $("strong", pinMain).textContent = text;
  $("small", pinMain).textContent = line;
  cancelWait.title = msg(current.random ? "cancelMatch" : "cancelWait");
  cancelWait.setAttribute("aria-label", cancelWait.title);
}
titleBtn(cancelWait, "cross", "");
cancelWait.addEventListener("click", () => cancelInvitation());
pinMain.addEventListener("click", () => {
  if (matched) enterMatch(anchorCenter(pin));
  else if (mine && !active()) open(pin, mine.random ? mine.board : view === "thread" ? current().board : activeBoard);
});
function sendOffer(data) {
  if (cloudLobby) {
    cloudLobby.send(data);
    return true;
  }
  if (socket?.readyState !== WebSocket.OPEN) return false;
  socket.send(JSON.stringify(data));
  return true;
}
function cancelInvitation() {
  if (inviteServer && (mine || joining || pendingOffer)) sendOffer({ type: "cancel" });
  mine = matched = joining = pendingOffer = null;
  if (view === "lobby") note.textContent = lobbyMessage();
  refreshOffers();
  syncPin();
  if (view === "room") refreshControls();
}
function enterMatch(from) {
  if (!matched || view === "editor") return;
  const entry = matched;
  if (view === "room") {
    if (selected.key === entry.key) return;
    disposeConversation();
    showLobby();
  }
  if (view !== "lobby")
    open(pin, entry.random ? entry.board : view === "thread" ? current().board : view === "list" ? activeBoard : entry.board);
  join(entry, from);
}
function offerStopped(problem) {
  const inCall = selected?.key && mine?.key === selected.key;
  mine = matched = joining = pendingOffer = null;
  if (inCall) {
    endCall();
    leaveRoom();
  }
  refreshOffers();
  syncPin();
  if (view === "room") refreshControls();
  if (newDialog.open) {
    $(".dialogError", newDialog).textContent = msg(problem);
    $("button[type=submit]", newDialog).disabled = false;
  } else if (active()) note.textContent = msg(problem);
}
function offerCreated(entry) {
  pendingOffer = null;
  mine = entry;
  if (newDialog.open) newDialog.close();
  if (view === "lobby" && searchActive && !entry.random) resetSearch();
  if (view === "lobby") page = null;
  refreshOffers();
  syncPin();
  if (view === "room") refreshControls();
  if (motion()) enter(pin, -6, 0, 295);
}
function connectOffers() {
  if (cloudLobby || !inviteServer || leavingPage || socket) return;
  const url = new URL("/invites", location.href);
  url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
  socket = new WebSocket(url);
  socket.addEventListener("message", (event) => receiveOffer(JSON.parse(event.data)));
  socket.addEventListener("close", () => {
    socket = null;
    offers = [];
    offersFailed = true;
    if (mine || joining || pendingOffer) offerStopped("pairError");
    refreshOffers();
    if (!leavingPage) reconnect = setTimeout(connectOffers, 2200);
  });
}
function receiveOffer({ type, entries, entry, guest }) {
  if (leavingPage) return;
  if (type === "unavailable") {
    offersFailed = true;
    syncStartTopic();
    if (view === "lobby") note.textContent = msg("forumUnavailable");
    return;
  }
  if (type === "offers") {
    offersReady = true;
    offersFailed = false;
    offers = entries;
    refreshOffers();
  } else if (type === "waiting") {
    if (pendingOffer) offerCreated(entry);
  } else if (type === "matched") {
    if (!mine && !joining && !pendingOffer) return;
    const previous = joining;
    if (newDialog.open) newDialog.close();
    entry.first = !guest;
    offers = offers.filter(offer => offer.key !== entry.key);
    mine = matched = entry;
    joining = pendingOffer = null;
    if (!guest) refreshOffers();
    syncPin();
    const enterRandom = entry.random && view === "lobby" && !document.hidden && !root.querySelector("dialog[open]");
    if (enterRandom || (!entry.random && guest &&
        (view === "lobby" || (view === "room" && selected.subject === entry.sample)))) {
      enterMatch(previous?.from || anchorCenter(pin));
    } else {
      if (view === "room") refreshControls();
      if (motion()) enter(pin, -5, 0, 340);
    }
  } else if (type === "gone") offerStopped(mine?.random ? "randomEnded" : "inviteGone");
  else if (type === "invalid" || type === "busy") offerStopped("pairError");
}
function beginRandom(previous = null) {
  if (previous) {
    if (view !== "room" || !previous.random || previous !== matched || pendingOffer) return;
    // Stop capture and release the old peer before initiating another match.
    disposeConversation();
    mine = matched = null;
    pendingOffer = { type: "next", board: previous.board, key: previous.key, language: previous.language ?? null };
    showLobby();
  } else {
    if (view !== "lobby" || mine || joining || pendingOffer) return;
    pendingOffer = { type: "random", board, language: chatLanguage };
  }
  syncPin();
  if (!sendOffer(pendingOffer)) offerStopped("pairError");
  else {
    if (!randomStart.hidden) randomStart.focus({ preventScroll: true });
    else cancelWait.focus({ preventScroll: true });
    pulse(6);
  }
}
function postOffer(board, title, sample) {
  if (mine || joining || pendingOffer) return;
  pendingOffer = { type: "create", board, title, sample };
  if (!inviteServer || !sendOffer(pendingOffer)) offerStopped("pairError");
}
function chooseOffer(entry, item) {
  if (isMine(entry)) return;
  if (mine) {
    if (motion()) enter(pin, -6, 0, 235);
    note.textContent = msg("waitFirst");
    return;
  }
  if (joining || pendingOffer) return;
  joining = { key: entry.key, from: anchorCenter(item) };
  if (!sendOffer({ type: "join", key: entry.key })) offerStopped("pairError");
}
function newInvitation(prefill = "") {
  if (view !== "lobby" || mine || pendingOffer || joining) return;
  newDialog.replaceChildren();
  button(newDialog, "dismiss", "cross", "", () => newDialog.close(), msg("close"));
  el(newDialog, "h2", "", msg("newLive")).id = "vc-new-live";
  const form = el(newDialog, "form", "liveForm");
  const known = prefill ? sections.findIndex((_, id) => searchIndex.titleSubject(id, prefill)) : -1;
  let chosen = board ?? (known >= 0 ? known : 1);
  if (board === null) {
    const choices = el(form, "fieldset", "pickBoard");
    el(choices, "legend", "", msg("community"));
    const options = el(choices, "div", "choiceGrid");
    boardIcons.forEach((_, i) => {
      const label = el(options, "label");
      const radio = el(label, "input");
      radio.type = "radio";
      radio.name = "section";
      radio.value = String(i);
      radio.checked = i === chosen;
      el(label, "span", "", boardName(i));
      radio.addEventListener("change", () => {
        chosen = i;
        nameInput();
      });
    });
  }
  const field = el(form, "label", "invitationField"),
    caption = el(field, "span");
  const input = el(field, "input");
  input.type = "text";
  input.required = true;
  input.maxLength = 48;
  input.value = prefill;
  input.autocomplete = "off";
  function nameInput() {
    const { field } = sections[chosen];
    caption.textContent = msg(field);
    input.placeholder = msg("titleHint");
  }
  nameInput();
  const error = el(form, "div", "dialogError");
  error.setAttribute("role", "alert");
  const footer = el(form, "div", "formFooter");
  el(footer, "span", "", cloudLobby ? msg("publicInvite") : msg("privateLabel") + " · " + msg("localOnly"));
  const submit = button(footer, "pill", "", msg("createLive"));
  submit.type = "submit";
  function validateTitle() {
    const length = input.value.trim().length;
    submit.disabled = !length || length > input.maxLength;
    error.textContent = length > input.maxLength ? length + " / " + input.maxLength : "";
  }
  validateTitle();
  input.addEventListener("input", validateTitle);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (submit.disabled || !input.value.trim()) return;
    submit.disabled = true;
    const title = input.value.trim();
    postOffer(chosen, title, searchIndex.titleSubject(chosen, title));
  });
  newDialog.showModal();
  input.focus({ preventScroll: true });
  if (motion()) enter(newDialog, 8, 0, 210);
}
addLive.addEventListener("click", () => newInvitation(searchActive ? searchBox.value.trim() : ""));
newDialog.addEventListener("close", () => {
  if (cloudLobby && pendingOffer) cancelInvitation();
});
newDialog.addEventListener("click", (e) => {
  if (e.target !== newDialog) return;
  const r = newDialog.getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
    newDialog.close();
});
window.addEventListener("pagehide", () => {
  leavingPage = true;
  if (cloudLobby) cancelInvitation();
  cloudLobby?.pause();
  clearTimeout(reconnect);
  socket?.close();
});
window.addEventListener("pageshow", (event) => {
  leavingPage = false;
  connectOffers();
  if (event.persisted) cloudLobby?.load();
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) cloudLobby?.pause();
  else cloudLobby?.changed();
});
window.addEventListener("online", () => cloudLobby?.changed());
connectOffers();
