// Match public titles and boards only. Never infer a transcript or an author.
function createTopicSearch(entries, liveIndex, labels) {
  const categories = Object.values(labels).map((row) => row.map(liveSearchKey));
  return function findTopics(groups, board, query, locale) {
    const key = liveSearchKey(query);
    if (!key) return [];
    const tokens = query.trim().split(/\s+/u).map(liveSearchKey).filter(Boolean);
    const scope = board === null ? entries : entries.filter((entry) => entry.board === board);
    const matches = new Map(liveIndex.find(scope, query, locale).map((hit) => [hit.entry.subject, hit]));
    const results = [];
    for (const thread of groups) {
      if (board !== null && thread.board !== board) continue;
      const title = liveSearchKey(thread.title);
      const sub = liveSearchKey(thread.sub);
      const related = matches.get(liveIndex.titleSubject(thread.board, thread.title));
      const category = categories.some(row => row[thread.board] === key);
      let rank = Infinity, alt = "";
      if (title === key) rank = 0;
      else if (related) {
        rank = 1 + related.rank;
        alt = related.matched;
      } else if (title.startsWith(key)) rank = 2;
      else if (title.includes(key)) rank = 3;
      else if (tokens.length > 1 && tokens.every(t => title.includes(t))) rank = 4;
      else if (sub.includes(key) || category || (sub && key.startsWith(sub) && title.includes(key.slice(sub.length)))) rank = 5;
      if (Number.isFinite(rank)) results.push({ thread, rank, alt });
    }
    return results.sort((a, b) => a.rank - b.rank);
  };
}
