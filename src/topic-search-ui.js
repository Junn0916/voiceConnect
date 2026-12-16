const topicSearch = (() => {
  const panel = $(".topicSearch", header);
  const findTopics = createTopicSearch(
    topicMeta,
    translations,
    catalogFor(null),
    searchIndex,
    liveContent.zh,
  );
  const { searchBox, clearKey, countLabel, resultList, resetSearch, syncQuery } = bindSearchBox(
    panel,
    () => view === "list",
    () => refresh(true),
    () => searchBox.blur(),
  );
  let active = false,
    savedScroll = null,
    feedScroll = null;
  const scrollY = () => (localMode ? window.scrollY : 0);
  function restoreScroll(y) {
    if (localMode && y !== null) window.scrollTo({ top: y, behavior: "instant" });
  }
  function openThread(thread, item) {
    if (view !== "list" || !active) return;
    savedScroll = { y: scrollY(), top: resultList.scrollTop, thread };
    selectedTopic = thread;
    hovered = -1;
    showGroup(true, item.getBoundingClientRect());
    restoreScroll(0);
    $(".back").focus({ preventScroll: true });
  }
  function refresh(reset = false) {
    const query = searchBox.value.trim();
    const first = !!query && !active;
    if (first) feedScroll = scrollY();
    active = !!query;
    if (reset) savedScroll = null;
    clearKey.hidden = !searchBox.value;
    deck.inert = active;
    scene.classList.toggle("findingTopics", active);
    resultList.hidden = !active;
    if (!active) {
      resultList.replaceChildren();
      countLabel.textContent = "";
    } else {
      const hits = findTopics(allGroups, activeBoard, query, locale);
      const scroll = reset ? 0 : resultList.scrollTop;
      const items = document.createDocumentFragment();
      const status = hits.length ? msg("searchCount", hits.length) : msg("noResults");
      if (countLabel.textContent !== status) countLabel.textContent = status;
      if (!hits.length) {
        const empty = el(items, "div", "emptySearch");
        el(empty, "span", "", status);
        if (query.length <= 90)
          button(empty, "makeFromSearch", "attach", msg("post"), () => {
            savedScroll = { y: scrollY(), top: 0, thread: null };
            edit(-1, query);
            restoreScroll(0);
          });
      }
      let returnTo = null;
      for (const { thread, alt } of hits) {
        const row = button(items, "resultItem", "", "", () => openThread(thread, row));
        const sample = thread.posts[0].id;
        const hint = thread.sub + (alt ? " · " + alt : "") + " · " + timeLabel(stats[sample][0]);
        fillSearchResult(row, thread.board, thread.title, hint, sample);
        if (thread === savedScroll?.thread) returnTo = row;
      }
      resultList.replaceChildren(items);
      resultList.scrollTop = savedScroll?.top ?? scroll;
      if (savedScroll) {
        const { y } = savedScroll;
        savedScroll = null;
        fitHeight();
        restoreScroll(y);
        (returnTo || searchBox).focus({ preventScroll: true });
      }
      if (first) enter(resultList, -5, 0, 220);
    }
    if (view === "list") {
      hovered = -1;
      fitHeight();
      if (!active) restoreScroll(feedScroll);
      pulse(5);
    }
    if (!active) feedScroll = null;
  }
  function localize() {
    const label = activeBoard === null ? msg("searchTopics") : msg("searchInBoard", boardName(activeBoard));
    searchBox.placeholder = label;
    searchBox.setAttribute("aria-label", label);
    panel.setAttribute("aria-label", label);
    clearKey.setAttribute("aria-label", msg("clearSearch"));
    if (view === "list") {
      const changed = syncQuery();
      if (changed || active) refresh(changed);
    }
  }
  function clear() {
    if (active || searchBox.value || sharedSearchQuery) resetSearch();
    selectedTopic = null;
    savedScroll = null;
  }
  return {
    clear,
    localize,
    get active() {
      return active;
    },
    height: () => resultList.offsetHeight,
  };
})();
