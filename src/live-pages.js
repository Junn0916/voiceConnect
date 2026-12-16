// Every entry has a permanent room key. Pagination, translation and the route
// used to enter Live must never change which pair of speakers can meet.
function liveCatalog(topics, movieCount, sections) {
  const movieBoard = 1;
  const counts = new Map();
  const entries = topics.flatMap((topic, id) => {
    if (topic.board === movieBoard) return [];
    const depth = counts.get(topic.board) || 0;
    counts.set(topic.board, depth + 1);
    return [{ id, board: topic.board, score: topic.score, depth, subject: "b" + topic.board + "-" + id }];
  });
  // Forum posts put one featured thread per board first. Live labels and
  // their extra conversations are grouped by board, then by post within it.
  entries.sort((a, b) => a.board - b.board || a.depth - b.depth);
  entries.forEach((entry, i) => {
    entry.labelIndex = i;
    entry.clip = entry.id + "-";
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
        score: 0,
        clip: "extra-" + id + "-",
        // The first extra recording was assigned room 32. Keep old links stable
        // even as new boards add more forum posts.
        subject: "b" + board + "-" + (32 + id),
      });
    }
  }
  const all = [...entries, ...extras];
  const films = Array.from({ length: movieCount }, (_, id) => ({
    id,
    board: movieBoard,
    clip: "movie-" + id + "-",
    subject: "b" + movieBoard + "-" + id,
  }));
  // Pick one subject per board before repeating it, and distribute movies
  // across the mix instead of putting every film on the same page.
  const ordered = [...all].sort((a, b) => a.depth - b.depth || b.score - a.score);
  const total = ordered.length + films.length;
  let f = 0,
    s = 0;
  const mixed = Array.from({ length: total }, (_, index) => {
    return Math.round(((index + 1) * films.length) / total) > f ? films[f++] : ordered[s++];
  });
  return (board) =>
    board === null ? mixed : board === movieBoard ? films : all.filter((item) => item.board === board);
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
