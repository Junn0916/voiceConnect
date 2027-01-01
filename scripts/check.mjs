import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { Script, runInNewContext } from "node:vm";
const root = fileURLToPath(new URL("../", import.meta.url));
const read = (...path) => readFileSync(join(root, ...path), "utf8");
const json = (...path) => JSON.parse(read(...path));
const locales = json("src", "languages.json");
const keys = Object.keys(locales);
assert.deepEqual(keys.slice().sort(), [
  "de",
  "en",
  "es",
  "fr",
  "hi",
  "id",
  "it",
  "ja",
  "ko",
  "pt",
  "ru",
  "vi",
  "zh",
]);
const resolve = runInNewContext(read("src", "preferences.js") + "\nlistenerLocale");
for (const [pref, languages, expected] of [
  ["auto", ["zh-Hant-TW", "ja-JP"], "zh"],
  ["auto", ["ar-EG", "pt-BR", "en"], "pt"],
  ["auto", ["nl", "vi-VN"], "vi"],
  ["auto", ["de-CH"], "de"],
  ["auto", ["in_ID"], "id"],
  ["auto", ["en-GB", "hi-IN"], "en"],
  ["auto", ["hi-IN", "de"], "hi"],
  ["auto", [], "en"],
  ["unknown", ["nn-NO"], "en"],
  ["ko", ["en-US"], "ko"],
  ["ja", ["zh-CN"], "ja"],
])
  assert.equal(resolve(keys, pref, languages), expected);
const ui = json("src", "ui.json");
const topics = json("src", "topics.json");
const html = read("index.html");
const js = html.match(/<script>([\s\S]+?)<\/script>/)?.[1];
assert.ok(js);
const png = readFileSync(join(root, "assets", "voice-connect.png")).toString("base64");
const frame = readFileSync(join(root, "assets", "voice-connect-cloud.png"));
assert.ok(
  frame.equals(readFileSync(join(root, "output", "voice-frames", "0232_99-0_0_138_77_125_57_56.png"))),
);
assert.ok(read("assets", "voice-connect.svg").includes(frame.toString("base64")));
assert.ok(html.includes('<link rel="icon" type="image/png" href="data:image/png;base64,' + png + '"'));
assert.ok(html.includes('<img src="data:image/png;base64,' + png + '"'));
assert.doesNotMatch(js, /recordNaturalFrame|voiceSignature|voiceContour|\/capture\//);
assert.ok(html.includes('class="budget personalBudget '));
assert.ok(js.includes('landing.addEventListener("click", () => privateLive.open(landing, null))'));
assert.match(html, /class="liveHeading tabs"[^>]*>\s*<span class="liveCurrent"[^\n]*Live<\/span>\s*<button[^>]*class="toPosts /);
assert.match(html, /class="liveLink [^\n]*Live<\/button>\s*<span class="postTab"/);
assert.ok(js.includes("syncPersonalBudget()"));
assert.ok(html.includes('class="support chatLanguageDialog"'));
assert.ok(js.includes(read("src","match-language.js")));
assert.ok(!js.includes("__CHAT_LANGUAGE__"));
assert.ok(!js.includes("127.0.0.1:49867/personal"));
assert.ok(html.includes('href="https://x.com/Junn0321" target="_blank" rel="noopener noreferrer"'));
assert.ok(!/\$200|data-shared-credit|apiCredit|playDemo|previewZero|apiSandbox|\.demoControl|demoInstructions|Tweak\(/i.test(html));
assert.match(html, /<button type="button" class="donate [^>]*>[\s\S]*?<span>Donate<\/span>\s*<\/button>/);
assert.match(html, /<a class="followX [^>]* hidden>[\s\S]*?<span>Follow<\/span>\s*<\/a>/);
assert.equal((html.match(/href="https:\/\/x\.com\/Junn0321"/g) || []).length, 1);
assert.doesNotMatch(js, /followX\.click\(|PaymentRequest\(|\.checkout\.sessions/);
assert.ok(js.includes(".eq(\"seed\", false)"));
assert.ok(js.includes("const keyFieldHTML"));
assert.ok(js.includes("inviteAfterUse()") && js.includes("followMoment.hidden = true"));
assert.ok(!/\b(sk-proj-\w{20,}|window\.open\s*\()/.test(js));
assert.ok(js.includes("https://platform.openai.com/api-keys"));
assert.ok(js.includes("gpt-realtime-translate"));
for (const step of [
  "Create new secret key",
  "Expiration date",
  "Monthly spend limit",
  "Set hard limit",
  "Save",
]) {
  assert.ok(js.includes(step), "Missing settings guide step " + step);
}
// The isolated key field exchanges only with OpenAI. The page receives only a
// translation client secret and uses it for the fixed WebRTC endpoint.
const field = read("src", "key-field.html");
const exchange = JSON.stringify(field).replaceAll("<", "\\u003c");
const direct = read("src", "direct-translation.js");
assert.ok(js.includes(exchange) && js.includes(direct));
const download = 'await fetch(signedUrl, { credentials: "omit", referrerPolicy: "no-referrer" })';
assert.ok(js.includes(download));
const trace = js.match(/fetch\("\/cdn-cgi\/trace",\s*\{\s*cache:\s*"no-store",\s*credentials:\s*"omit",\s*redirect:\s*"error",?\s*\}\)/)?.[0];
assert.ok(trace);
const remaining = js.replace(exchange, "").replace(direct, "").replace(download, "").replace(trace, "");
assert.doesNotMatch(remaining, /api\.openai\.com|Authorization:|Bearer |\bfetch\s*\(/);
assert.doesNotMatch(html, /sk-(?:proj-|admin-)?[A-Za-z0-9_-]{24,}|ek_[A-Za-z0-9_-]{24,}/);
const directUi = read("src", "personal-direct.js");
assert.equal(directUi.match(/localStorage/g)?.length, 1);
assert.ok(
  directUi.includes("const storage=window.localStorage") ||
    directUi.includes("const storage = window.localStorage"),
);
for (const file of [
  field,
  direct,
  directUi.replace("window.localStorage", ""),
  read("src", "day-allowance.js"),
]) {
  assert.doesNotMatch(
    file,
    /localStorage|sessionStorage|indexedDB|sendBeacon|document\.cookie|console\.|getUserMedia/,
  );
}
assert.match(field, /connect-src https:\/\/api\.openai\.com\/v1\/realtime\/translations\/client_secrets;/);
assert.ok(direct.includes("https://api.openai.com/v1/realtime/translations/calls"));
assert.match(js, /setAttribute\("sandbox",\s*"allow-scripts"\)/);
assert.equal(Array.from(js.matchAll(/\bfetch\s*\(/g)).length, 4);
assert.doesNotMatch(html, /SONORA_ECHO_SEAL|__ECHO_[A-Z_]+__|__EARTH__|__COUNTRIES__/);
const shareUI = read("src", "echoes.js");
assert.ok(shareUI.includes("[10, 30, 60, 120]"));
assert.doesNotMatch(shareUI, /echoAgree|op: "renew"|tr\("renew"\)|\.type = "checkbox"/);
const shareText = json("src", "echo-ui.json");
assert.ok(shareText.terms.every(s => s.includes("2") && !s.includes("3")));
assert.ok(shareText.policy.every(s => s.includes("2")));
assert.ok(shareText.confirm.every(s => s.includes("{0}")));
for (const [key,labels] of Object.entries(json("src","echo-ui.json"))) {
  assert.equal(labels.length, keys.length, key);
  const args = s => [...s.matchAll(/\{\d\}/g)].map(x=>x[0]).sort().join(",");
  assert.ok(labels.every(s=>s.trim() && args(s)===args(labels[0])),key);
}
assert.ok(js.includes("await fetch(signedUrl,"));
assert.match(html, /<title>Sonora · /);
assert.ok(!html.includes("Voice Connect"));
assert.ok(html.includes('alt="Sonora"'));
assert.ok(html.includes('data-package="@supabase/supabase-js"'));
assert.ok(html.includes('data-package="@breezystack/lamejs"'));
assert.match(json("src", "supabase.json").publishableKey, /^sb_publishable_/);
assert.doesNotMatch(html, /sb_secret_[a-zA-Z0-9_-]+|SUPABASE_SERVICE_ROLE_KEY/);

assert.ok(!js.includes("sessionStorage.setItem"));

assert.doesNotMatch(html, /__(?:LIVE_FIELD|TOPIC_FIELD|SCOPE)__/);
for (const scope of ["live", "topic"]) {
  assert.equal(html.split('id="vc-' + scope + '-results"').length, 2);
  assert.ok(html.includes('aria-controls="vc-' + scope + '-results"'));
}
new Script(js);
assert.doesNotMatch(
  js,
  /__(?:FORUM_API|FORUM_SYNC|FORUM_CONFIG|LOCAL|META|SECTIONS|BOARDS|PREFERENCES|PRIVATE_LIVE|LIVE_SEARCH_UI|PERSONAL|KEY_GUIDE|KEY_FIELD|DAY_ALLOWANCE|DIRECT_TRANSLATION|PERSONAL_DIRECT|CAPTURE|LIVE_CONTENT|LANGS|NAVIGATION|INVITATIONS|LANGUAGE_MENU|COPY|BOARD_LABELS|LINES|STATS|SAMPLES)__/,
);
// The pinned Supabase browser SDK contains its own XHR fallback.
const supabaseSdk = read("node_modules", "@supabase", "supabase-js", "dist", "umd", "supabase.js")
  .replace(/[ \t]+$/gm, (spaces) => spaces.replaceAll(" ", "\\x20").replaceAll("\t", "\\t"));
assert.ok(html.includes(supabaseSdk));
assert.doesNotMatch(
  html.replace(supabaseSdk, ""),
  /OPENAI_API_KEY|output\/imagegen|gpt-image-|\bXMLHttpRequest\b|new WebSocket\((?!url\))|欢迎语|重播欢迎|["']intro["']|[Gg]reeting/,
);
for (const [, key] of js.matchAll(/\bmsg\("([a-zA-Z]+)"/g)) assert.ok(ui[key], "Missing " + key);
for (const [key, labels] of Object.entries(ui)) {
  assert.equal(labels.length, keys.length, key);
  assert.ok(
    labels.every((s) => !!s.trim() && s !== "_" && s.includes("{n}") === labels[0].includes("{n}")),
    key,
  );
}
const base = json("src", "threads.json");
const sections = json("src", "sections.json");
const firstPost = sections.map((_, i) => topics.findIndex((t) => t.board === i));
assert.equal(sections.length, 10);
assert.equal(new Set(sections.map((s) => s.slot)).size, sections.length);
assert.equal(topics.length, 40);
assert.equal(sections[8].field, "bookTitle");
assert.equal(sections[9].field, "animeTitle");
assert.ok(sections.every((s) => ui[s.field] && s.icon));
for (let board = 0; board < sections.length; board++) {
  assert.equal(topics[firstPost[board]].board, board);
  assert.equal(topics.filter((t) => t.board === board).length, 4);
}
for (const lang of keys) {
  const messages = json("src", "threads" + (lang === "zh" ? "" : "." + lang) + ".json");
  assert.equal(messages.length, topics.length);
  assert.equal(new Set(firstPost.map((i) => messages[i][0])).size, sections.length);
  assert.equal(new Set(messages.map((a) => a[1])).size, topics.length, lang);
  for (const [i, row] of messages.entries()) {
    assert.equal(row[0], messages[firstPost[topics[i].board]][0]);
    assert.equal(row.length, base[i].length);
    assert.ok(row.every((s) => s.trim()));
    assert.ok(html.includes(JSON.stringify(row[0])));
    assert.ok(!html.includes(JSON.stringify(row[2])), "Synthetic transcript shipped");
  }
}
let clips = 0;
for (const [i, topic] of topics.entries()) {
  const folder = ["assets", "voices", topic.audio === "zh" ? "" : topic.audio];
  const stats = json(...folder, "selected.json");
  for (const j of base[i].slice(2).keys()) {
    const id = i + "-" + j;
    const [seconds, wave] = stats[id];
    assert.ok(seconds > 0 && seconds < 90, id);
    assert.match(wave, /^[A-Z]{88}$/);
    const bytes = readFileSync(join(root, ...folder, id + ".mp3"));
    assert.ok(bytes.length > 1000 && !html.includes(bytes.toString("base64")), id);
    clips++;
  }
}
console.log(
  "Passed language detection and overrides,",
  keys.length,
  "locales,",
  topics.length,
  "topics,",
  clips,
  "synthetic clips excluded. Verified the two explicit OpenAI endpoints and isolated key field.",
);

assert.ok(html.includes("data-local-pairs") || html.includes("dataset.localPairs"));
assert.ok(
  html.includes('new URL("/pair", location.href)') || html.includes('new URL("/pair",location.href)'),
);
const archive = json("src", "live-content.json");
const rooms = {};
for (const lang of keys) {
  const { subjects, movies, extras } = archive[lang];
  assert.equal(subjects.length, 36);
  assert.equal(extras.length, 52);
  assert.equal(new Set(movies.map(([title]) => title)).size, 24);
  for (const [title, ...lines] of [...extras, ...movies]) {
    assert.ok(title && html.includes(JSON.stringify(title)));
    assert.ok(lines.every((text) => text.trim() && !html.includes(JSON.stringify(text))));
  }
  rooms[lang] = { subjects, movies: movies.map(([title]) => title), extras: extras.map(([title]) => title) };
}
assert.ok(html.includes(JSON.stringify(rooms)));
const liveWaveforms = json("assets", "voices", "live", "selected.json");
assert.equal(
  Object.keys(liveWaveforms).length,
  [...archive.zh.movies, ...archive.zh.extras].reduce((n, row) => n + row.length - 1, 0),
);
for (const [key, [duration, peaks]] of Object.entries(liveWaveforms)) {
  assert.match(peaks, /^[A-Z]{88}$/);
  assert.ok(duration > 0.45);
  assert.ok(
    !html.includes(readFileSync(join(root, "assets", "voices", "live", key + ".mp3")).toString("base64")),
  );
}
console.log("Verified Live titles and exclusion of all 176 synthetic Live clips.");

const { livePage, liveCatalog, liveBoardOrder, liveBoardCatalog } = runInNewContext(
  read("src", "live-pages.js") + "\n({liveCatalog,livePage,liveBoardOrder,liveBoardCatalog})",
);
const catalog = liveCatalog(topics, rooms.en.movies.length, sections);
const boardOrder = Array.from(liveBoardOrder(sections));
assert.equal(boardOrder[0], null);
assert.equal(boardOrder.length, sections.length + 1);
assert.deepEqual(boardOrder.slice(1, 4).map(id => sections[id].key), ["film", "anime", "books"]);
assert.deepEqual(new Set(boardOrder), new Set([null, ...sections.keys()]));
const popular = catalog(null);
assert.equal(popular.length, 112);
assert.equal(new Set(popular.map((x) => x.subject)).size, popular.length);
const leading = [
  "开放世界",
  "星际穿越",
  "人工智能",
  "长焦镜头",
  "夜班地铁",
  "前奏",
  "越位",
  "实体按键",
  "三体",
  "葬送的芙莉莲",
];
for (let board = 0; board < sections.length; board++) {
  const scoped = catalog(board);
  assert.equal(scoped.length, board === 1 ? 24 : board >= 8 ? 16 : 8);
  if (board >= 8) {
    assert.ok(popular.slice(0, 6).some((entry) => entry.board === board));
    for (const lang of keys) {
      const works = scoped.map((entry) =>
        entry.extra ? rooms[lang].extras[entry.id] : rooms[lang].subjects[entry.labelIndex],
      );
      assert.equal(new Set(works).size, 16);
      assert.ok(works.every((name) => name.trim() && !/[?？]/.test(name)));
    }
  }
  assert.equal(
    board === 1 ? rooms.zh.movies[scoped[0].id] : rooms.zh.subjects[scoped[0].labelIndex],
    leading[board],
  );
  for (const entry of scoped) {
    assert.equal(entry.board, board);
    assert.equal(
      popular.find((e) => e.subject === entry.subject),
      entry,
    );
    assert.equal(entry.clip, undefined);
    if (!entry.extra && board !== 1) assert.equal(topics[entry.id].board, board);
  }
}
for (const [width, size] of [
  [320, 6],
  [630, 8],
  [1119, 8],
  [1120, 12],
  [1440, 12],
]) {
  for (const id of [null, ...sections.keys()]) {
    const all = catalog(id);
    let p = livePage(all, width);
    const seen = [];
    assert.equal(p.size, size);
    assert.equal(p.pages, Math.ceil(all.length / size));
    for (let i = 0; i < p.pages; i++) {
      assert.equal(p.index, i);
      assert.ok(p.items.length > 0 && p.items.length <= size);
      seen.push(...p.items);
      const prev = livePage(all, width, p.offset, -1);
      assert.equal(prev.index, (i - 1 + p.pages) % p.pages);
      p = livePage(all, width, p.offset, 1);
    }
    assert.equal(p.index, 0);
    assert.deepEqual(seen, [...all]);
  }
}
console.log("Verified 112 lookup titles, board mappings, page boundaries and stable room keys.");

const { createLiveSearch, liveSampleTitle } = runInNewContext(
  read("src", "live-search.js") + "\n({createLiveSearch,liveSampleTitle})",
);
const index = createLiveSearch(popular, rooms);
const lookup = (scope, query, locale = "zh") => index.find(catalog(scope), query, locale);
for (const board of [8, 9]) {
  for (const entry of catalog(board)) {
    for (const lang of keys) {
      const title = liveSampleTitle(entry, rooms[lang]);
      assert.equal(lookup(board, title, lang === "en" ? "zh" : "en")[0]?.entry, entry, lang + " " + title);
    }
  }
}
for (const [input, name] of [
  ["《三体》", "三体"],
  ["ＳＡＮ ＴＩ", "三体"],
  ["the three body problem", "三体"],
  ["3 body", "三体"],
  ["芙莉蓮", "葬送的芙莉莲"],
  ["fulilian", "葬送的芙莉莲"],
  ["Frieren", "葬送的芙莉莲"],
  ["進撃の巨人", "进击的巨人"],
  ["AOT", "进击的巨人"],
  ["Dungeon Meshi", "迷宫饭"],
  ["KAFKA SHORE", "海边的卡夫卡"],
  ["千寻", "千与千寻"],
  ["Píng Pong", "乒乓"],
  ["哈比人", "霍比特人"],
  ["NARUTO", "火影忍者"],
]) {
  const found = lookup(null, input, "en");
  assert.ok(found.length, input);
  assert.equal(liveSampleTitle(found[0].entry, rooms.zh), name, input);
}
assert.equal(lookup(null, "san ti").length, 1);
assert.equal(lookup(8, "芙莉莲").length, 0);
assert.equal(lookup(9, "三体").length, 0);
assert.equal(lookup(null, "《 》").length, 0);
assert.equal(lookup(null, "").length, 0);
const live = { key: "active", board: 8, title: "三体" };
const custom = { key: "named", board: 8, title: "A different book" };
const sample = { key: "linked", board: 9, title: "迷宫饭", sample: "b9-37" };
const allOffers = [live, custom, sample];
for (const id of boardOrder) {
  const scoped = liveBoardCatalog(id, allOffers, null, null);
  assert.ok(scoped.every(e => id === null || e.board === id));
  const expected = allOffers.filter(e => id === null || e.board === id);
  assert.deepEqual(Array.from(scoped), expected);
  assert.equal(liveBoardCatalog(id, [], null, null).length, 0);
  const own = liveBoardCatalog(id, [custom, sample], live, null);
  assert.deepEqual(Array.from(own), expected);
  assert.deepEqual(Array.from(liveBoardCatalog(id, allOffers, live, null)), expected);
  assert.deepEqual(Array.from(liveBoardCatalog(id, allOffers, live, live)), expected.filter(e => e !== live));
}
assert.equal(liveBoardCatalog(null, popular, null, null).length, 0);
assert.equal(index.find(liveBoardCatalog(null, [], null, null), "三体", "zh").length, 0);
assert.equal(index.find(liveBoardCatalog(8, [], live, null), "Three-body", "en")[0].entry, live);
assert.equal(livePage([], 390).items.length, 0);
assert.equal(livePage([custom], 390).items.length, 1);
console.log("Verified real Live tickets only, empty boards, own waiting card and matched ticket removal.");
assert.equal(index.sampleFor(live), "b8-32");
assert.equal(index.find([custom, ...popular, live], "three-body", "en")[0].entry, live);
assert.equal(index.find([sample, ...popular], "Delicious in Dungeon", "zh")[0].entry, sample);
assert.equal(index.find([custom, ...popular], "different", "zh")[0].entry, custom);
console.log(
  "Verified cross-language Live search for Books and Anime, aliases, local invitations and board limits.",
);

const createTopicSearch = runInNewContext(
  read("src", "live-search.js") + "\n" + read("src", "topic-search.js") + "\ncreateTopicSearch",
);
const translations = Object.fromEntries(
  keys.map((lang) => [lang, json("src", "threads" + (lang === "zh" ? "" : "." + lang) + ".json")]),
);
const labels = Object.fromEntries(keys.map(lang => [lang, firstPost.map(i => translations[lang][i][0])]));
const searchForum = createTopicSearch(popular, index, labels);
const forumThreads = popular.map(entry => ({
  board: entry.board, sub: labels.zh[entry.board], title: liveSampleTitle(entry, rooms.zh),
}));
const findTopics = (query, board = null) => searchForum(forumThreads, board, query, "zh");
assert.equal(searchForum([], null, "三体", "zh").length, 0);
for (const [query, expected] of [
  ["百年孤独", "百年孤独"], ["SĀN TǏ", "三体"], ["3 Body Problem", "三体"],
  ["Frieren", "葬送的芙莉莲"], ["芙莉蓮", "葬送的芙莉莲"], ["Dungeon Meshi", "迷宫饭"],
  ["AOT", "进击的巨人"], ["Interstellar", "星际穿越"], ["机械键盘", "机械键盘"],
]) {
  assert.equal(findTopics(query)[0]?.thread.title, expected, query);
}
assert.equal(findTopics("书籍").length, 16);
assert.equal(findTopics("Books").filter(({ thread }) => thread.board === 8).length, 16);
assert.ok(findTopics("Books").some(hit => hit.alt === "Used bookstores"));
assert.equal(findTopics("三体", 9).length, 0);
assert.equal(findTopics("   ").length, 0);
assert.equal(findTopics("未收录的讨论").length, 0);
const localThread = { board: 9, sub: "动漫", title: "芙莉莲的旅行笔记" };
const customThread = { board: null, sub: "我的电台", title: "星期四的第一首歌" };
forumThreads.unshift(localThread, customThread);
assert.equal(findTopics("旅行笔记")[0].thread, localThread);
assert.equal(findTopics("旅行笔记", 8).length, 0);
assert.equal(findTopics("我的电台")[0].thread, customThread);
assert.equal(findTopics("星期四")[0].thread, customThread);
console.log("Verified forum search across languages, boards, work aliases and empty feeds.");

// Drive the same input handlers used by the two panels, including an IME edit.
const bindQuery = runInNewContext(read("src", "search-ui.js") + "\nbindSearchBox", {
  root: new EventTarget(),
  $: (selector, panel) => panel[selector],
  titleBtn() {},
});
function searchPanel() {
  const panel = new EventTarget();
  panel[".searchInput"] = Object.assign(new EventTarget(), { value: "" });
  panel[".clearSearch"] = new EventTarget();
  return bindQuery(
    panel,
    () => true,
    () => {},
    () => {},
  );
}
const topicPanel = searchPanel(),
  livePanel = searchPanel();
topicPanel.searchBox.dispatchEvent(new Event("compositionstart"));
topicPanel.searchBox.value = "san ti";
topicPanel.searchBox.dispatchEvent(new Event("input"));
assert.equal(livePanel.syncQuery(), false);
topicPanel.searchBox.value = "三体";
topicPanel.searchBox.dispatchEvent(new Event("compositionend"));
assert.equal(livePanel.syncQuery(), true);
assert.equal(livePanel.searchBox.value, "三体");
assert.equal(lookup(8, livePanel.searchBox.value)[0].entry.subject, "b8-32");
assert.equal(livePanel.syncQuery(), false);
livePanel.searchBox.value = "小王子";
livePanel.searchBox.dispatchEvent(new Event("input"));
assert.equal(topicPanel.syncQuery(), true);
assert.equal(findTopics(topicPanel.searchBox.value, 8)[0].thread.title, "小王子");
for (const [source, destination] of [
  [topicPanel, livePanel],
  [livePanel, topicPanel],
]) {
  source.searchBox.value = "Frieren";
  source.searchBox.dispatchEvent(new Event("input"));
  destination.syncQuery();
  assert.equal(destination.searchBox.value, "Frieren");
  source.resetSearch();
  assert.equal(destination.syncQuery(), true);
  assert.equal(destination.searchBox.value, "");
}
console.log("Verified two-way Topics and Live query sync, IME input and clearing from either panel.");

// Reuse the app's navigation code. Only rendering, scroll and the live room are stubbed.
const nav = {
  view: "lobby", sharedSearchQuery: "Dune", activeBoard: null, publishing: false,
  localMode: true, window: { scrollY: 0, scrollTo({ top }) { this.scrollY = top; } },
  boardLiveLink: {}, allGroups: [{ posts: [{ id: "root" }] }],
  current: () => nav.allGroups[0],
  toList() { nav.view = "list"; },
  showGroup(play) { assert.equal(play, false); nav.view = "thread"; },
  returnHome() { nav.view = "home"; },
  topicSearch: {
    position: () => ({ top: 127 }),
    restore(saved) { nav.resultsTop = saved?.top; },
  },
  privateLive: {
    position: () => ({ board: 1, offset: 12, orbit: 0.43, resultsTop: 235 }),
    open(source, board, saved) { nav.view = "lobby"; nav.live = saved; },
    closeLobby(saved) { nav.showSavedView(saved); },
    leaveRoom() { nav.view = "lobby"; },
  },
};
runInNewContext(read("src", "view-history.js"), nav);
nav.browsePosts();
assert.deepEqual([nav.view, nav.activeBoard, nav.sharedSearchQuery], ["list", 1, "Dune"]);
nav.activeBoard = 8;
nav.sharedSearchQuery = "三体";
nav.window.scrollY = 120;
nav.rememberView();
nav.view = "thread";
nav.rememberView();
nav.view = "lobby";
nav.sharedSearchQuery = "Frieren";
nav.browsePosts();
nav.previous();
assert.deepEqual([nav.view, nav.sharedSearchQuery], ["lobby", "Frieren"]);
nav.view = "room";
nav.previous();
assert.equal(nav.view, "lobby");
nav.previous();
assert.deepEqual([nav.view, nav.selectedTopic.posts[0].id, nav.activeBoard], ["thread", "root", 8]);
nav.previous();
assert.deepEqual([nav.view, nav.sharedSearchQuery, nav.window.scrollY, nav.resultsTop], ["list", "三体", 120, 127]);
nav.previous();
assert.deepEqual([nav.view, nav.live.board, nav.live.offset, nav.live.resultsTop, nav.sharedSearchQuery],
  ["lobby", 1, 12, 235, "Dune"]);
nav.previous();
assert.equal(nav.view, "home");
console.log("Verified Back across Live, Posts, threads and room exit with per-screen search and paging.");
