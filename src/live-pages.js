// Every entry has a permanent room key. Pagination, translation and the route
// used to enter Live must never change which pair of speakers can meet.
function liveCatalog(topics, movieCount, sections) {
  const movieBoard = 1;
  const counts = new Map();
  const entries = topics.flatMap((topic, id) => {
    if (topic.board === movieBoard) return [];
    const depth = counts.get(topic.board) || 0;
    counts.set(topic.board, depth + 1);
    return [{ id, board: topic.board, depth, subject: "b" + topic.board + "-" + id }];
  });
  // Keep the established subject IDs stable across languages.
  entries.sort((a, b) => a.board - b.board || a.depth - b.depth);
  entries.forEach((entry, i) => {
    entry.labelIndex = i;
  });
  const extras = [];
  for (const [board, section] of sections.entries()) {
    for (let i = 0; i < section.extraCount; i++) {
      const id = extras.length;
      extras.push({
        board,
        depth: counts.get(board) + i,
        extra: true,
        id,
        subject: "b" + board + "-" + (32 + id),
      });
    }
  }
  const all = [...entries, ...extras];
  const films = Array.from({ length: movieCount }, (_, id) => ({
    id,
    board: movieBoard,
    subject: "b" + movieBoard + "-" + id,
  }));
  // Pick one subject per board before repeating it, and distribute movies
  // across the mix instead of putting every film on the same page.
  const priority = [0, 8, 2, 9, 3, 4, 5, 6, 7];
  const ordered = [...all].sort((a, b) =>
    a.depth - b.depth || priority.indexOf(a.board) - priority.indexOf(b.board));
  const total = ordered.length + films.length;
  let f = 0,
    s = 0;
  const mixed = Array.from({ length: total }, (_, index) => {
    return Math.round(((index + 1) * films.length) / total) > f ? films[f++] : ordered[s++];
  });
  return (board) =>
    board === null ? mixed : board === movieBoard ? films : all.filter((item) => item.board === board);
}

// Keep board IDs stable for existing invitations, even when the display order changes.
function liveBoardOrder(sections) {
  const featured = ["film", "anime", "books"];
  const priority = (id) => {
    const index = featured.indexOf(sections[id].key);
    return index < 0 ? featured.length : index;
  };
  return [null, ...sections.map((_, id) => id).sort((a, b) => priority(a) - priority(b))];
}

// A public card requires a real open ticket. The server omits the host's own
// ticket, so add it once for the host, and only until a guest is matched.
function liveBoardCatalog(board, offers, mine, matched) {
  const inScope = (entry) => board === null || entry.board === board;
  const waiting = offers.filter(e => e.key && e.key !== mine?.key && inScope(e));
  if (mine?.key && !mine.random && !matched && inScope(mine)) waiting.unshift(mine);
  return waiting;
}

function livePageSize(width) {
  return width >= 1120 ? 12 : width >= 630 ? 8 : 6;
}
function livePage(catalog, width, anchorIndex = 0, step = 0) {
  const size = livePageSize(width);
  const pages = Math.max(1, Math.ceil(catalog.length / size));
  const anchor = Math.max(0, Math.min(catalog.length - 1, anchorIndex));
  const index = (Math.floor(anchor / size) + (step % pages) + pages) % pages;
  const offset = index * size;
  return { index, offset, size, pages, items: catalog.slice(offset, offset + size) };
}
