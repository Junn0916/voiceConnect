// Only explicit screen changes go on this tab's stack. Filters, pagination,
// translations and background refreshes update the screen already being viewed.
const viewTrail = [];

function rememberView() {
  if (view === "home") return;
  const saved = {
    view,
    query: sharedSearchQuery,
    board: activeBoard,
    y: localMode ? window.scrollY : 0,
  };
  if (view === "lobby") Object.assign(saved, privateLive.position());
  else if (view === "list") saved.search = topicSearch.position();
  else if (view === "thread") saved.threadId = current().posts[0].id;
  else return;
  viewTrail.push(saved);
  return saved;
}

function browsePosts() {
  if (view !== "lobby") return;
  const { board, query } = rememberView();
  privateLive.closeLobby({ view: "list", board, query });
}

function showSavedView(saved) {
  sharedSearchQuery = saved.query;
  if (saved.view === "lobby") {
    privateLive.open(boardLiveLink, saved.board, saved);
  } else {
    activeBoard = saved.board;
    if (saved.view === "home") returnHome();
    else if (saved.view === "thread") {
      selectedTopic = allGroups.find(g => g.posts[0].id === saved.threadId);
      if (selectedTopic) showGroup(false);
      else return showSavedView(viewTrail.pop() ?? { view: "list", board: saved.board, query: saved.query });
    } else {
      toList();
      topicSearch.restore(saved.search);
    }
  }
  if (localMode) window.scrollTo({ top: saved.y ?? 0, behavior: "instant" });
}

function previous() {
  if (publishing || view === "home") return;
  // Leaving a private conversation must still tear down the call. Never replay
  // a join or reopen a microphone through navigation history.
  if (view === "room") return privateLive.leaveRoom();
  const saved = viewTrail.pop() ?? { view: "home", board: null, query: "" };
  if (view === "lobby") privateLive.closeLobby(saved);
  else showSavedView(saved);
}
