// Search the full forum, including discussions that aren't featured on the front
// page. All matches refer to the original thread so replies and votes stay intact.
function createTopicSearch(metadata, translations, entries, liveIndex, zh) {
  const packs = Object.entries(translations);
  const subjects = new Map();
  const vocabulary = metadata.map((topic, i) => {
    const work = entries.find((entry) => {
      if (entry.extra || entry.board !== topic.board) return false;
      // Film rooms have their own IDs. Only link a film explicitly named
      // in the thread. Other boards have one built-in subject per thread.
      if (topic.board === 1) return translations.zh[i][1].includes("《" + liveSampleTitle(entry, zh) + "》");
      return entry.id === i;
    });
    if (work) subjects.set(i, work.subject);
    return packs.map(([lang, rows]) => {
      const [board, title, ...lines] = rows[i];
      return {
        lang,
        title,
        key: liveSearchKey(title),
        category: liveSearchKey(board),
        speech: lines.map((text) => ({ text, key: liveSearchKey(text) })),
      };
    });
  });

  return function findTopics(groups, board, query, locale) {
    const key = liveSearchKey(query);
    if (!key) return [];
    const tokens = query.trim().split(/\s+/u).map(liveSearchKey).filter(Boolean);
    const scope = board === null ? entries : entries.filter((entry) => entry.board === board);
    const matches = new Map(liveIndex.find(scope, query, locale).map((hit) => [hit.entry.subject, hit]));
    const shortWord = /^[a-z]{1,3}$/.test(key);
    const acronym = shortWord && Array.from(matches.values()).some((hit) => hit.rank === 0);
    // Two-letter terms such as AI must not match the middle of foreign words
    // or join letters on opposite sides of a space.
    const wholeWord = (text) =>
      text
        .split(/[^\p{Script=Latin}\p{N}]+/u)
        .some((token) => (acronym ? token === key.toUpperCase() : liveSearchKey(token) === key));
    const results = [];
    for (const thread of groups) {
      if (board !== null && thread.board !== board) continue;
      let rank = Infinity,
        alt = "";
      const main = liveSearchKey(thread.title);
      const names = vocabulary[thread.example] || [];
      const consider = (value, matched = "") => {
        if (value < rank) {
          rank = value;
          alt = matched;
        }
      };
      function checkTitle(name, text) {
        if (shortWord && name !== key && !wholeWord(text || thread.title) && thread.example !== undefined)
          return;
        if (name === key) consider(0, text);
        else if (name.startsWith(key)) consider(2, text);
        else if (name.includes(key)) consider(3, text);
        else if (tokens.length > 1 && tokens.every((t) => name.includes(t))) consider(4, text);
      }
      checkTitle(main, "");
      const work =
        thread.example === undefined
          ? liveIndex.titleSubject(thread.board, thread.title)
          : subjects.get(thread.example);
      const related = matches.get(work);
      if (related && (!acronym || related.rank === 0)) {
        const hint = main.includes(liveSearchKey(related.matched)) ? "" : related.matched;
        consider(1 + related.rank, hint);
      }
      const sub = liveSearchKey(thread.sub);
      if (shortWord ? sub === key : sub.includes(key)) consider(5);
      if (sub && key.startsWith(sub) && key !== sub && main.includes(key.slice(sub.length))) consider(4);
      for (const lang of names) {
        if (lang.lang !== locale) checkTitle(lang.key, lang.title);
        if (lang.category === key) consider(5);
        // Search only supplied captions. No microphone or transcription API.
        if (
          (lang.lang === locale || lang.lang === metadata[thread.example].audio) &&
          lang.speech.some((line) => (shortWord ? wholeWord(line.text) : line.key.includes(key)))
        )
          consider(6);
      }
      if (Number.isFinite(rank)) results.push({ thread, rank, alt });
    }
    return results.sort((a, b) => a.rank - b.rank);
  };
}
