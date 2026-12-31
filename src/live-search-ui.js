// Search reads the whole current scope, leaving the carousel's page and angle
// untouched so closing a result returns to the same place.
const searchPanel = $(".liveSearch");
const { searchBox, clearKey, countLabel, resultList, resetSearch, syncQuery } = bindSearchBox(
  searchPanel,
  () => view === "lobby",
  () => setSearch(true),
  () => lobby.focus({ preventScroll: true }),
);
let searchActive = false;
const entryKey = (entry) => entry.key || entry.subject;

// Keep the strip inside the search area so swiping boards never turns the room carousel.
const boardStrip = el(searchPanel, "div", "liveBoards");
$(".searchBar", searchPanel).after(boardStrip);
const boardList = el(boardStrip, "div", "liveBoardList");
boardList.setAttribute("role", "toolbar");
const boardOrder = liveBoardOrder(sections);
function selectLiveBoard(id) {
  if (view !== "lobby") return;
  if (id === board) return revealBoard(true);
  const direction = boardOrder.indexOf(id) > boardOrder.indexOf(board) ? 1 : -1;
  board = id;
  catalog = scopeCatalog();
  const first = livePage(catalog, w);
  if (searchActive) renderPage(first);
  else movePage(first, direction);
  localizeSearch(true);
  note.textContent = lobbyMessage();
}
const filters = boardOrder.map((id) => {
  const item = button(boardList, "liveBoard", id === null ? "" : "section" + id, "", () => selectLiveBoard(id));
  const text = el(item, "span");
  return { id, item, text };
});
function scrollBoards(direction) {
  boardList.scrollBy({
    left: direction * (boardList.clientWidth - 85),
    behavior: motion() ? "smooth" : "instant",
  });
}
const earlierBoards = button(boardStrip, "boardStep earlier", "previous", "", () => scrollBoards(-1));
const laterBoards = button(boardStrip, "boardStep later", "next", "", () => scrollBoards(1));
earlierBoards.tabIndex = laterBoards.tabIndex = -1;
function syncBoardEdges() {
  earlierBoards.hidden = boardList.scrollLeft < 1;
  laterBoards.hidden = boardList.scrollLeft + boardList.clientWidth >= boardList.scrollWidth - 1;
}
function revealBoard(animate = false) {
  if (view !== "lobby" || !boardList.clientWidth) return;
  const { item } = filters[boardOrder.indexOf(board)];
  const x = item.offsetLeft - boardList.scrollLeft;
  if (x < 35 || x + item.offsetWidth > boardList.clientWidth - 35) {
    boardList.scrollTo({
      left: item.offsetLeft - (boardList.clientWidth - item.offsetWidth) / 2,
      behavior: animate && motion() ? "smooth" : "instant",
    });
  }
  syncBoardEdges();
}
function updateBoardActivity() {
  const waiting = new Set(offers.filter(e => e.key !== mine?.key).map(e => e.board));
  for (const { id, item } of filters) {
    const available = id !== null && waiting.has(id);
    item.classList.toggle("available", available);
    if (available) item.setAttribute("aria-description", "Live · " + msg("waitShort"));
    else item.removeAttribute("aria-description");
  }
}
boardList.addEventListener("scroll", syncBoardEdges, { passive: true });
new ResizeObserver(() => revealBoard()).observe(boardList);
boardList.addEventListener("keydown", (event) => {
  const index = boardOrder.indexOf(board);
  const last = filters.length - 1;
  const target = {
    ArrowLeft: index ? index - 1 : last,
    ArrowRight: index === last ? 0 : index + 1,
    Home: 0,
    End: last,
  }[event.key];
  if (!Number.isInteger(target)) return;
  event.stopPropagation();
  event.preventDefault();
  const { item } = filters[target];
  item.focus({ preventScroll: true });
  item.click();
});
// Recenter the sphere in the remaining space as the result tray grows or
// shrinks. Measuring on resize keeps layout reads out of the animation loop.
let searchHeight = 140;
new ResizeObserver(([entry]) => {
  if (!searchActive || view !== "lobby" || !entry.contentRect.height) return;
  const next = entry.contentRect.height;
  if (Math.abs(next - searchHeight) > 14 && !transition) beginTravel(0.38);
  searchHeight = next;
  pulse(2);
}).observe(searchPanel);

function localizeSearch(boardChanged = false) {
  lobby.setAttribute("aria-label", board === null ? "Live" : boardName(board) + " Live");
  boardList.setAttribute("aria-label", msg("community"));
  earlierBoards.setAttribute("aria-label", msg("community") + " · " + msg("prevPage"));
  laterBoards.setAttribute("aria-label", msg("community") + " · " + msg("nextPage"));
  for (const { id, item, text } of filters) {
    text.textContent = id === null ? msg("allBoards") : boardName(id);
    item.setAttribute("aria-pressed", String(id === board));
    item.tabIndex = id === board ? 0 : -1;
  }
  updateBoardActivity();
  revealBoard(boardChanged);
  const labels = { books: "searchBooks", anime: "searchAnime", film: "searchMovies" };
  const key = board === null ? "searchAllLive" : labels[sections[board].key];
  const label = key ? msg(key) : msg("searchInBoard", boardName(board));
  searchBox.placeholder = label;
  searchBox.setAttribute("aria-label", label);
  searchPanel.setAttribute("aria-label", label);
  clearKey.setAttribute("aria-label", msg("clearSearch"));
  if (syncQuery()) setSearch(true);
  else if (searchActive) renderResults(boardChanged);
}

function renderResults(reset = false, source = catalog) {
  if (view !== "lobby" || !searchActive) return;
  const query = searchBox.value.trim();
  const hits = searchIndex.find(source, query, locale);
  const scrollY = reset ? 0 : resultList.scrollTop;
  const focused = resultList.contains(document.activeElement);
  const savedKey = focused ? document.activeElement.dataset.result : null;
  const fragment = document.createDocumentFragment();
  let resultFocus = null;
  const status = hits.length ? msg("searchCount", hits.length) : msg("noResults");
  if (countLabel.textContent !== status) countLabel.textContent = status;
  if (!hits.length) {
    const empty = el(fragment, "div", "emptySearch");
    if (mine) button(empty, "makeFromSearch", "next", msg(matched ? "joinNow" : "myLive"), showMyLive);
    else if (offersFailed || !inviteServer) el(empty, "span", "", msg("forumUnavailable"));
    else if (!offersReady) el(empty, "span", "", msg("connecting"));
    else {
      const create = button(empty, "makeFromSearch", "attach", msg("startTopic"), () => newInvitation(query));
      create.setAttribute("aria-haspopup", "dialog");
      el(create, "span", "", query);
    }
  }
  for (const { entry, matched: match } of hits) {
    const name = topicName(entry);
    const own = isMine(entry);
    const row = own
      ? el(fragment, "div", "resultItem myInvitation")
      : button(fragment, "resultItem", "", "", () => {
          if (view === "lobby" && searchActive) chooseOffer(entry, row);
        });
    row.dataset.result = entryKey(entry);
    if (savedKey === row.dataset.result) resultFocus = row;
    const alt = liveSearchKey(match) === liveSearchKey(name) ? "" : " · " + match;
    fillSearchResult(
      row,
      entry.board,
      name,
      own ? waitingLabel() : boardName(entry.board) + alt,
      own ? undefined : null,
    );
  }
  resultList.replaceChildren(fragment);
  syncStartTopic();
  resultList.scrollTop = scrollY;
  if (focused) (resultFocus || searchBox).focus({ preventScroll: true });
}
function setSearch(reset = false) {
  const active = !!searchBox.value.trim();
  const changed = active !== searchActive;
  clearKey.hidden = !searchBox.value;
  if (changed) {
    hoverReset();
    if (view === "lobby") beginTravel(0.56);
  }
  searchActive = active;
  lobby.classList.toggle("searching", active);
  cloud.inert = active;
  resultList.hidden = !active;
  if (active) {
    renderResults(reset);
    if (changed) enter(resultList, -5, 0, 220);
  } else {
    resultList.replaceChildren();
    countLabel.textContent = "";
    idleUntil = now() + 0.9;
  }
  syncControls();
  pulse(5);
}
lobby.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && searchActive && !e.isComposing) {
    e.preventDefault();
    e.stopPropagation();
    resetSearch(true);
  }
});
