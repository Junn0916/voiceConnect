// A snapshot contains only metadata and this listener's own flags. Fetch MP3s on play.
const forumSync = (() => {
  if (!forum) return null;
  const pendingVotes = new Set();
  let loading = false, dirty = false, delayed = 0, unwatch, down = false, revision = 0;

  function message() {
    return down ? msg("forumUnavailable") : "";
  }
  function showStatus() {
    if (["home", "list", "thread"].includes(view)) note.textContent = message();
  }
  function receive(rows) {
    const before = view === "thread" ? current() : null;
    const saved = new Map(allGroups.flatMap((g) => g.posts).map((p) => [p.id, p]));
    const roots = new Map(allGroups.map((g) => [g.posts[0].id, g]));
    const indexes = new Map();
    const topics = [];
    let redraw = false;
    for (const row of rows) {
      let p = saved.get(row.id);
      if (row.seed) continue;
      const mine = !!row.sonora_authors?.post_id;
      const vote = row.sonora_votes?.[0]?.value ?? 0;
      const score = row.points - vote;
      if (row.root_id === before?.posts[0].id &&
          (!p || p.vote !== vote || p.score !== score || !!p.mine !== mine)) redraw = true;
      const parent = row.parent_id === null ? -1 : indexes.get(row.parent_id);
      if (parent === undefined) continue;
      p ??= { id: row.id, fold: false };
      Object.assign(p, { cloud: true, mine, parent, owner: row.is_op, createdAt: row.created_at });
      stats[p.id] = [row.duration_ms / 1000, row.wave];
      if (parent === -1) {
        const g = roots.get(p.id) || {};
        Object.assign(g, {
          board: row.board, sub: row.board === null ? row.community : boardName(row.board),
          title: row.title, posts: [p],
        });
        indexes.set(p.id, 0);
        roots.set(p.id, g);
        topics.push(g);
      } else {
        const thread = roots.get(row.root_id);
        if (!thread) continue;
        indexes.set(p.id, thread.posts.length);
        thread.posts.push(p);
      }
      if (p) Object.assign(p, { vote, score });
    }
    const next = topics.reverse();
    const changed = next.length !== allGroups.length || next.some((g, i) => allGroups[i] !== g);
    allGroups.splice(0, allGroups.length, ...next);
    if (before) {
      if (!next.includes(before)) previous();
      else if (redraw) showGroup(false);
    } else if (changed) {
      updateFeed();
      syncBoards();
      measure();
      lattice(now());
    } else {
      setDeckDetails();
      if (topicSearch.active) topicSearch.localize();
    }
    showStatus();
    pulse();
  }
  const blocked = () => document.hidden || view === "editor" || privateLive.active() ||
    pendingVotes.size || (view === "thread" && (playing || seqRun || activeID));
  function schedule() {
    dirty = true;
    clearTimeout(delayed);
    delayed = setTimeout(refresh, 240);
  }
  async function refresh() {
    if (loading || blocked() || !dirty) return;
    loading = true;
    dirty = false;
    const expected = revision;
    try {
      const rows = await forum.list();
      if (blocked() || expected !== revision) dirty = true;
      else {
        down = false;
        receive(rows);
      }
    } catch {
      down = true;
      showStatus();
    } finally {
      loading = false;
      if (dirty && !blocked()) schedule();
    }
  }
  function connect() {
    if (document.hidden) {
      unwatch?.();
      unwatch = null;
      return;
    }
    unwatch ??= forum.watch(schedule, privateLive.offersChanged, worldEchoes.changed);
    schedule();
  }
  async function vote(post, value) {
    if (pendingVotes.has(post.id)) return;
    pendingVotes.add(post.id);
    revision++;
    try {
      const points = await forum.vote(post.id, value);
      post.score = points - value;
      post.vote = value;
      down = false;
      showStatus();
    } finally {
      pendingVotes.delete(post.id);
      schedule();
    }
  }
  function start() {
    document.addEventListener("visibilitychange", connect);
    window.addEventListener("online", connect);
    window.addEventListener("pageshow", connect);
    window.addEventListener("pagehide", () => { unwatch?.(); unwatch = null; });
    connect();
  }
  return { start, schedule, message, vote, resume: () => { if (dirty) schedule(); },
    published: () => { revision++; schedule(); } };
})();
