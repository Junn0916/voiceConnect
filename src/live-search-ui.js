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

function localizeSearch() {
  const labels = { books: "searchBooks", anime: "searchAnime", film: "searchMovies" };
  const key = board === null ? "searchAllLive" : labels[sections[board].key] || "searchLive";
  const label = msg(key);
  searchBox.placeholder = label;
  searchBox.setAttribute("aria-label", label);
  searchPanel.setAttribute("aria-label", label);
  clearKey.setAttribute("aria-label", msg("clearSearch"));
  if (syncQuery()) setSearch(true);
  else if (searchActive) renderResults();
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
    el(empty, "span", "", status);
    if (!mine && query.length <= 48) {
      button(empty, "makeFromSearch", "attach", msg("newLive"), () => newInvitation(query));
    }
  }
  for (const { entry, matched } of hits) {
    const name = topicName(entry);
    const row = button(fragment, "resultItem", "", "", () => {
      if (view !== "lobby" || !searchActive) return;
      if (entry.key) chooseOffer(entry, row);
      else join(entry, anchorCenter(row));
    });
    row.dataset.result = entryKey(entry);
    if (savedKey === row.dataset.result) resultFocus = row;
    const alt = liveSearchKey(matched) === liveSearchKey(name) ? "" : " · " + matched;
    fillSearchResult(
      row,
      entry.board,
      name,
      boardName(entry.board) + alt,
      entry.key ? null : entry.clip + "0",
    );
  }
  resultList.replaceChildren(fragment);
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
