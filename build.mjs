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

const roomData = data("src", "live-content.json");
const movies = roomData.zh.movies;
for (const lang of keys) {
  const pack = roomData[lang];
  if (
    pack?.movies.length !== movies.length ||
    pack.movies.some((r, i) => r.length < 3 || r.length !== movies[i].length || r.some((t) => !t)) ||
    pack.extras.length !== extraCount ||
    pack.extras.some((row) => row.length !== 3 || row.some((text) => !text)) ||
    pack.subjects.length !== topics.filter((t) => t.board !== 1).length
  )
    throw Error("Incomplete Live locale " + lang);
}
const content = {},
  waveforms = {};
for (const [key, row] of Object.entries(copy)) {
  if (keys.length !== row.length || row.some((v) => !v)) throw Error("Missing translation in " + key);
}
for (const lang of keys) {
  const suffix = lang === "zh" ? "" : "." + lang;
  content[lang] = data("src", "threads" + suffix + ".json");
  if (content[lang].length !== topics.length) throw new Error("Missing topic in " + lang);
  if (
    content[lang].length !== content.zh.length ||
    content[lang].some((rows, i) => rows.length !== content.zh[i].length)
  )
    throw Error("Mismatched message counts in " + lang);
}
const tracks = topics.flatMap(({ audio }, index) =>
  content.zh[index].slice(2).map((_, part) => ({ audio, id: index + "-" + part })),
);
for (const [prefix, rows] of [
  ["movie", movies],
  ["extra", roomData.zh.extras],
]) {
  rows.forEach((row, i) =>
    row.slice(1).forEach((_, part) => tracks.push({ audio: "live", id: prefix + "-" + i + "-" + part })),
  );
}
for (const audio of new Set(tracks.map((t) => t.audio))) {
  Object.assign(waveforms, data("assets", "voices", audio === "zh" ? "" : audio, "selected.json"));
}
function packageClips(inBrowser) {
  const media = {};
  for (const { id, audio } of tracks) {
    const dir = inBrowser
      ? join(root, "assets", "voices", audio === "zh" ? "" : audio)
      : join(process.env.VC_PREVIEW, audio);
    if (!waveforms[id]?.[0]) throw Error("Missing audio " + id);
    media[id] = read(join(dir, id + (inBrowser ? ".mp3" : ".ogg"))).toString("base64");
  }
  return media;
}
function layout(inBrowser) {
  const variables = {
    LOCAL: inBrowser,
    CAPTURE: load("src", "capture-worklet.js"),
    META: topics,
    SECTIONS: sections,
    LIVE_CONTENT: roomData,
    LANGS: languages,
    COPY: copy,
    LINES: content,
    STATS: waveforms,
    SAMPLES: packageClips(inBrowser),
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
      ]
        .map((n) => load("src", n + ".js"))
        .join("\n"),
    )
    .replace("__LIVE_SEARCH_UI__", () => load("src", "live-search-ui.js"))
    .replace("__INVITATIONS__", () => load("src", "invitations.js"))
    .replace("__NAVIGATION__", () => load("src", "navigation.js"))
    .replace("__PERSONAL__", () => load("src", "personal.js"))
    .replace("__DAY_ALLOWANCE__", () => load("src", "day-allowance.js"))
    .replace("__DIRECT_TRANSLATION__", () => load("src", "direct-translation.js"))
    .replace("__PERSONAL_DIRECT__", () => load("src", "personal-direct.js"))
    .replace("__KEY_FIELD__", () => JSON.stringify(load("src", "key-field.html")).replaceAll("<", "\\u003c"))
    .replace("__KEY_GUIDE__", () => load("src", "key-guide.js"))
    .replace("__LANGUAGE_MENU__", () => load("src", "language-menu.js"))
    .replace(/__(LOCAL|META|SECTIONS|LANGS|COPY|LINES|STATS|SAMPLES|LIVE_CONTENT|CAPTURE)__/g, (_, k) =>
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
    load("src", "personal-direct.css");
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
  if (!process.env.VC_PREVIEW) throw Error("Set VC_PREVIEW to the folder of compressed sample voices.");
  const fragment = layout(false);
  if (Buffer.byteLength(fragment) > 1000000) throw Error("Conversation preview too large");
  write(process.argv[2], fragment);
}
