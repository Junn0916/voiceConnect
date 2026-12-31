// Topics and Live share only the committed text in this tab. Each view
// searches its own scope when shown, without opening a result or the mic.
let sharedSearchQuery = "";

// Keep keyboard navigation and IME handling identical in both search fields.
function bindSearchBox(searchPanel, enabled, onInput, onBlur) {
  const searchBox = $(".searchInput", searchPanel),
    clearKey = $(".clearSearch", searchPanel),
    countLabel = $(".resultCount", searchPanel),
    resultList = $(".searchResults", searchPanel);
  let composing = false;
  function commitQuery() {
    sharedSearchQuery = searchBox.value;
    onInput();
  }
  function syncQuery() {
    if (composing || searchBox.value === sharedSearchQuery) return false;
    searchBox.value = sharedSearchQuery;
    return true;
  }
  function resetSearch(focus = false) {
    searchBox.value = "";
    composing = false;
    commitQuery();
    if (focus) searchBox.focus({ preventScroll: true });
  }
  titleBtn(clearKey, "cross", "");
  clearKey.addEventListener("click", () => resetSearch(true));
  searchBox.addEventListener("compositionstart", () => (composing = true));
  searchBox.addEventListener("compositionend", () => {
    composing = false;
    if (enabled()) commitQuery();
  });
  searchBox.addEventListener("input", (e) => {
    if (!e.isComposing && !composing && enabled()) commitQuery();
  });
  searchPanel.addEventListener("keydown", (e) => {
    // Arrow keys edit the query and navigate results, never turn lobby pages.
    e.stopPropagation();
    if (e.isComposing || composing || e.keyCode === 229) return;
    if (e.key === "Escape") {
      e.preventDefault();
      if (searchBox.value) resetSearch(true);
      else onBlur();
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Enter"].includes(e.key)) return;
    const rows = $$("button", resultList);
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && rows.length) {
      e.preventDefault();
      const i = rows.indexOf(e.target);
      const next = e.key === "ArrowDown" ? Math.min(i + 1, rows.length - 1) : i < 0 ? rows.length - 1 : i - 1;
      const dest = rows[next] || searchBox;
      dest.focus({ preventScroll: true });
      if (dest !== searchBox) dest.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter" && e.target === searchBox) {
      e.preventDefault();
      if (rows.length) rows[0].click();
    }
  });
  root.addEventListener("keydown", (e) => {
    if (
      enabled() &&
      e.key === "/" &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      !e.isComposing &&
      !$("dialog[open]") &&
      $(".languagePanel").hidden
    ) {
      e.preventDefault();
      searchBox.focus();
      searchBox.select();
    }
  });

  return { searchBox, clearKey, countLabel, resultList, resetSearch, syncQuery };
}

function fillSearchResult(row, board, name, hint, clip) {
  const left = el(row, "span", "resultSymbol");
  left.setAttribute("aria-hidden", "true");
  left.append(icon(board === null ? "chat" : "section" + board));
  const body = el(row, "span", "resultCopy");
  el(body, "span", "resultName", name);
  el(body, "span", "resultHint", hint);
  if (clip === undefined) {
    const action = el(row, "span", "startLive");
    action.append(icon("attach"));
    el(action, "span", "", msg("newLive"));
    row.setAttribute("aria-haspopup", "dialog");
  } else if (clip === null) {
    const live = el(row, "span", "availableNow");
    el(live, "i", "liveIcon");
    el(live, "span", "", "Live");
  } else {
    const cv = el(row, "canvas", "resultWave");
    cv.setAttribute("aria-hidden", "true");
    wave(cv, clip, -1, true);
  }
  row.append(icon("next"));
}
