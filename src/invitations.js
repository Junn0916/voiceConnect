// The invitation belongs to this tab, independently of the current view.
// This socket exchanges titles and room handles only. It never opens the mic.
const localPairs = localMode && document.documentElement.dataset.localPairs === "true" && !!window.WebSocket;
const cloudLobby = forum && !(localPairs && new URLSearchParams(location.search).has("local-live"))
  ? createCloudLobby(liveApi(backend, forum.identify), receiveOffer, () => view === "home" || view === "lobby")
  : null;
const inviteServer = !!cloudLobby || localPairs;
const lobbyMessage = () => msg(inviteServer ? "cloudLive" : "forumUnavailable");
const actions = $(".liveActions"),
  addLive = $(".newLive"),
  newDialog = $(".createLiveDialog");
const pin = $(".waitingCard"),
  pinMain = $(".invitationStatus"),
  cancelWait = $(".cancelWait");
let socket = null,
  offers = [],
  mine = null,
  matched = null,
  joining = null,
  pendingOffer = null;
let reconnect,
  leavingPage = false;
const baseEntry = (entry) => entry.sample && catalogFor(entry.board).find((e) => e.subject === entry.sample);
function inviteTitle(entry) {
  const base = baseEntry(entry);
  return base ? topicName(base) : entry.title;
}
const scopeCatalog = () => {
  const extra = offers.filter((e) => board === null || e.board === board);
  // A waiting person replaces the matching create action.
  const live = mine ? [mine, ...extra] : extra;
  const represented = new Set(live.map(searchIndex.sampleFor));
  const samples = catalogFor(board).filter((e) => !represented.has(e.subject));
  return [...extra, ...samples];
};
function refreshOffers() {
  if (view === "home") {
    buildDeck();
    lattice(now());
    pulse(10);
    return;
  }
  if (view !== "lobby") return;
  const next = scopeCatalog();
  if (searchActive) renderResults(false, next);
  if (
    next.length === catalog.length &&
    next.every((entry, i) => (entry.key || entry.subject) === (catalog[i].key || catalog[i].subject))
  )
    return;
  const focused = invitations.find((inv) => inv.item === document.activeElement)?.entry;
  catalog = next;
  clearDeparture();
  renderPage(livePage(catalog, w, page?.offset));
  drawOrbit(now(), 0);
  if (focused) {
    const current = invitations.find((inv) =>
      inv.entry.key ? inv.entry.key === focused.key : inv.entry === focused,
    );
    (current?.item || lobby).focus({ preventScroll: true });
  }
  pulse(10);
}
function syncPinAction() {
  pinMain.disabled = view === "editor" || (!matched && active());
}
function syncPin() {
  const visible = mine && !(view === "room" && selected?.key === mine.key);
  root.classList.toggle("hasInvitation", !!visible);
  actions.hidden = !visible && view !== "lobby";
  addLive.hidden = !!visible || view !== "lobby";
  pin.hidden = !visible;
  privacy.hidden = view !== "room" || !!visible;
  titleBtn(addLive, "attach", msg("newLive"));
  addLive.setAttribute("aria-label", msg("newLive"));
  if (!visible) return;
  const text = inviteTitle(mine);
  const line = matched ? msg("joinNow") : msg("waitShort");
  pin.classList.toggle("ready", !!matched);
  syncPinAction();
  pinMain.title = text + " · " + line;
  $("strong", pinMain).textContent = text;
  $("small", pinMain).textContent = line;
  cancelWait.title = msg("cancelWait");
  cancelWait.setAttribute("aria-label", msg("cancelWait"));
}
titleBtn(cancelWait, "cross", "");
cancelWait.addEventListener("click", () => cancelInvitation());
pinMain.addEventListener("click", () => {
  if (matched) enterMatch(anchorCenter(pin));
  else if (mine && !active()) open(pin, view === "thread" ? current().board : activeBoard);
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
    open(pin, view === "thread" ? current().board : view === "list" ? activeBoard : entry.board);
  join(entry, from);
}
function offerStopped(problem) {
  const inCall = selected?.key && mine?.key === selected.key;
  mine = matched = joining = pendingOffer = null;
  if (inCall) {
    endCall();
    backFromLive();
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
  if (view === "lobby" && searchActive) resetSearch();
  if (view === "lobby") note.textContent = lobbyMessage();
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
    if (mine || joining || pendingOffer) offerStopped("pairError");
    refreshOffers();
    if (!leavingPage) reconnect = setTimeout(connectOffers, 2200);
  });
}
function receiveOffer({ type, entries, entry, guest }) {
  if (leavingPage) return;
  if (type === "unavailable") {
    if (view === "lobby") note.textContent = msg("forumUnavailable");
    return;
  }
  if (type === "offers") {
    offers = entries;
    refreshOffers();
  } else if (type === "waiting") {
    if (pendingOffer) offerCreated(entry);
  } else if (type === "matched") {
    if (!mine && !joining && !pendingOffer) return;
    const previous = joining;
    if (newDialog.open) newDialog.close();
    entry.first = !guest;
    mine = matched = entry;
    joining = pendingOffer = null;
    syncPin();
    if (guest && (view === "lobby" || (view === "room" && selected.subject === entry.sample))) {
      enterMatch(previous?.from || anchorCenter(pin));
    } else {
      if (view === "room") refreshControls();
      if (motion()) enter(pin, -5, 0, 340);
    }
  } else if (type === "gone") offerStopped("inviteGone");
  else if (type === "invalid" || type === "busy") offerStopped("pairError");
}
function postOffer(board, title, sample) {
  if (mine || joining || pendingOffer) return;
  pendingOffer = { type: "create", board, title, sample };
  if (!inviteServer || !sendOffer(pendingOffer)) offerStopped("pairError");
}
function chooseOffer(entry, item) {
  if (mine) {
    if (motion()) enter(pin, -6, 0, 235);
    note.textContent = msg("waitFirst");
    return;
  }
  if (joining || pendingOffer) return;
  joining = { key: entry.key, from: anchorCenter(item) };
  if (!sendOffer({ type: "join", key: entry.key })) offerStopped("pairError");
}
function suggestInvitation(entry) {
  if (mine) {
    note.textContent = msg("waitFirst");
    if (motion()) enter(pin, -6, 0, 235);
    return;
  }
  newInvitation(topicName(entry), entry.board);
}
function newInvitation(prefill = "", suggestedBoard = null) {
  if (view !== "lobby" || mine || pendingOffer || joining) return;
  newDialog.replaceChildren();
  button(newDialog, "dismiss", "cross", "", () => newDialog.close(), msg("close"));
  el(newDialog, "h2", "", msg("newLive")).id = "vc-new-live";
  const form = el(newDialog, "form", "liveForm");
  let chosen = board ?? suggestedBoard ?? 1;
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
    input.placeholder = field === "title" ? msg("titleHint") : topicName(catalogFor(chosen)[0]);
  }
  nameInput();
  const error = el(form, "div", "dialogError");
  error.setAttribute("role", "alert");
  const footer = el(form, "div", "formFooter");
  el(footer, "span", "", cloudLobby ? msg("publicInvite") : msg("privateLabel") + " · " + msg("localOnly"));
  const submit = button(footer, "pill", "", msg("createLive"));
  submit.type = "submit";
  submit.disabled = !input.value.trim();
  input.addEventListener("input", () => (submit.disabled = !input.value.trim()));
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
addLive.addEventListener("click", () =>
  newInvitation(searchActive && searchBox.value.trim().length <= 48 ? searchBox.value.trim() : ""),
);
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
  clearTimeout(reconnect);
  socket?.close();
});
window.addEventListener("pageshow", () => {
  leavingPage = false;
  connectOffers();
});
connectOffers();
