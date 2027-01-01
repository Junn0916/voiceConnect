import { readFileSync as read, writeFileSync as write } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const markURL = "data:image/png;base64," + read(join(root, "assets", "voice-connect.png")).toString("base64");
const compactMark = '<img src="' + markURL + '" width="48" height="48" alt="Sonora">';
const load = (...part) => read(join(root, ...part), "utf8");
const data = (...part) => JSON.parse(load(...part));
const forumConfig = data("src", "supabase.json");
if (!/^sb_publishable_[\w-]+$/.test(forumConfig.publishableKey) ||
    !/^https:\/\/[a-z]{20}\.supabase\.co$/.test(forumConfig.url)) throw Error("Expected a public Supabase client configuration");
function vendor(name, ...path) {
  // Preserve whitespace in the vendors' multiline JS strings across Git checkouts.
  const code = load("node_modules", ...path).replace(/<\/script/gi, "<\\/script")
    .replace(/[ \t]+$/gm, (spaces) => spaces.replaceAll(" ", "\\x20").replaceAll("\t", "\\t"));
  return '<script data-package="' + name + '">\n' + code + '\n</script>\n';
}
const libraries =
  vendor("@supabase/supabase-js", "@supabase", "supabase-js", "dist", "umd", "supabase.js") +
  vendor("@breezystack/lamejs", "@breezystack", "lamejs", "dist", "lamejs.iife.js");
const languages = data("src", "languages.json");
const keys = Object.keys(languages);
const topics = data("src", "topics.json");
const sections = data("src", "sections.json");
const copy = data("src", "ui.json");
const extraCount = sections.reduce((n, section) => n + section.extraCount, 0);
if (
  sections.some((section, i) => !section.icon || !copy[section.field] || !topics.some((t) => t.board === i))
)
  throw Error("Invalid section metadata");

// Only localised board names and topic titles belong in the public bundle.
// Old synthetic recordings, posts and replies stay out of the shipped site.
const library = data("src", "live-content.json");
const roomData = {}, boardLabels = {};
for (const [key, row] of Object.entries(copy)) {
  if (keys.length !== row.length || row.some((v) => !v)) throw Error("Missing translation in " + key);
}
for (const lang of keys) {
  const rows = data("src", "threads" + (lang === "zh" ? "" : "." + lang) + ".json");
  boardLabels[lang] = sections.map((_, id) => rows[topics.findIndex(t => t.board === id)][0]);
  const { subjects, movies, extras } = library[lang];
  if (movies.length !== library.zh.movies.length || extras.length !== extraCount ||
      subjects.length !== topics.filter(t => t.board !== 1).length) throw Error("Invalid titles " + lang);
  roomData[lang] = {
    subjects, movies: movies.map(([title]) => title), extras: extras.map(([title]) => title),
  };
}
function layout(inBrowser) {
  const variables = {
    LOCAL: inBrowser,
    CAPTURE: load("src", "capture-worklet.js"),
    META: topics.map(({ board }) => ({ board })),
    SECTIONS: sections,
    LIVE_CONTENT: roomData,
    LANGS: languages,
    COPY: copy,
    BOARD_LABELS: boardLabels,
  };
  const js = load("src", "voice.js")
    .replace("__FORUM_CONFIG__", () => JSON.stringify(forumConfig))
    .replace("__FORUM_API__", () => load("src", "forum.mjs").replace(/^export /gm, ""))
    .replace("__CLOUD_LIVE__", () => load("src", "cloud-live.mjs").replace(/^export /gm, ""))
    .replace("__FORUM_SYNC__", () => load("src", "forum-sync.js"))
    .replace("__PREFERENCES__", () => load("src", "preferences.js"))
    .replace("__BOARDS__", () => load("src", "boards.js"))
    .replace("__PRIVATE_LIVE__", () =>
      [
        "turns",
        "voice-session",
        "rtc",
        "live-pages",
        "live-search",
        "search-ui",
        "topic-search",
        "live",
        "topic-search-ui",
        "view-history",
      ]
        .map((n) => load("src", n + ".js"))
        .join("\n"),
    )
    .replace("__LIVE_SEARCH_UI__", () => load("src", "live-search-ui.js"))
    .replace("__INVITATIONS__", () => load("src", "invitations.js"))
    .replace("__CHAT_LANGUAGE__", () => load("src", "match-language.js"))
    .replace("__NAVIGATION__", () => load("src", "navigation.js"))
    .replace("__ECHOES__", () => load("src","echoes.js"))
    .replace("__ECHO_GLOBE__", () => "/* " + load("assets","world-atlas-LICENSE") + " */\n" + load("src","echo-globe.js"))
    .replace("__ECHO_ROOM__", () => load("src","echo-room.js"))
    .replace("__ECHO_STRINGS__", () => JSON.stringify(data("src","echo-ui.json")))
    .replace("__COUNTRIES__", () => JSON.stringify(data("src","country-centers.json")))
    .replace("__EARTH__", () => load("src","earth.b64").trim())
    .replace("__PERSONAL__", () => load("src", "quota-flame.mjs").replace(/^export /gm, "") + "\n" + load("src", "personal.js"))
    .replace("__DAY_ALLOWANCE__", () => load("src", "day-allowance.js"))
    .replace("__DIRECT_TRANSLATION__", () => load("src", "direct-translation.js"))
    .replace("__PERSONAL_DIRECT__", () => load("src", "personal-direct.js"))
    .replace("__KEY_FIELD__", () => JSON.stringify(load("src", "key-field.html")).replaceAll("<", "\\u003c"))
    .replace("__KEY_GUIDE__", () => load("src", "key-guide.js"))
    .replace("__LANGUAGE_MENU__", () => load("src", "language-menu.js"))
    .replace(/__(LOCAL|META|SECTIONS|LANGS|COPY|BOARD_LABELS|LIVE_CONTENT|CAPTURE)__/g, (_, k) =>
      JSON.stringify(variables[k]).replaceAll("<", "\\u003c"),
    );
  const css =
    load("src", "voice.css") +
    "\n" +
    load("src", "live.css") +
    "\n" +
    load("src", "navigation.css") +
    "\n" +
    load("src", "live-search.css") +
    "\n" +
    load("src", "personal.css") +
    "\n" +
    load("src", "key-guide.css") +
    "\n" +
    load("src", "personal-direct.css") + "\n" + load("src","echoes.css");
  const searchField = load("src", "search.html").trim();
  const ui = load("src", "shell.html")
    .replace("__MARK__", () => compactMark)
    .replace("__TOPIC_FIELD__", () => searchField.replaceAll("__SCOPE__", "topic"))
    .replace("__LIVE_FIELD__", () => searchField.replaceAll("__SCOPE__", "live"));
  return (
    ui.slice(0, ui.indexOf(">") + 1) +
    "\n<style>\n" +
    css +
    "</style>\n" +
    ui.slice(ui.indexOf(">") + 1, ui.lastIndexOf("</div>")) +
    (inBrowser ? libraries : "") +
    "<script>\n" +
    js +
    "</script>\n</div>\n"
  );
}
const shell =
  '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><link rel="icon" type="image/png" href="' +
  markURL +
  '"><title>Sonora · 用声音去链接世界</title><style>html,body{margin:0;background:white;min-height:100%;overscroll-behavior:none}body{min-height:100svh;display:flex;justify-content:center}main{width:100%;max-width:1440px;margin:0 auto}button:not(:disabled),select{cursor:pointer}button:disabled{opacity:1}*{-webkit-tap-highlight-color:transparent}</style></head><body><main>';
write(join(root, "index.html"), shell + layout(true) + "</main></body></html>");
if (process.argv[2]) {
  const fragment = layout(false);
  if (Buffer.byteLength(fragment) > 1000000) throw Error("Conversation preview too large");
  write(process.argv[2], fragment);
}
