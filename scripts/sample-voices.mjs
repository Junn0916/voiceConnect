// Synthesize a single source recording per demo post. UI language never changes the speaker.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const src = (name) => JSON.parse(readFileSync(join(root, "src", name + ".json"), "utf8"));
const topics = src("topics");
const temp = mkdtempSync(join(tmpdir(), "vc-voices-"));
const packs = {
  zh: [
    "Tingting",
    "Reed (Chinese (China mainland))",
    "Flo (Chinese (China mainland))",
    "Eddy (Chinese (China mainland))",
  ],
  en: ["Samantha", "Daniel", "Reed (English (US))", "Flo (English (US))"],
  ja: ["Kyoko", "Reed (Japanese (Japan))", "Flo (Japanese (Japan))", "Eddy (Japanese (Japan))"],
  ko: ["Yuna", "Reed (Korean (South Korea))", "Flo (Korean (South Korea))", "Eddy (Korean (South Korea))"],
};
const encode = (...args) => execFileSync("ffmpeg", ["-v", "error", "-nostdin", "-y", ...args]);
function profile(file) {
  const raw = encode("-i", file, "-ar", "16000", "-ac", "1", "-f", "s16le", "pipe:1");
  const pcm = new Int16Array(raw.buffer, raw.byteOffset, raw.length / 2);
  const values = Array.from({ length: 88 }, (_, i) => {
    const start = Math.floor((i * pcm.length) / 88),
      end = Math.floor(((i + 1) * pcm.length) / 88);
    let energy = 0;
    for (let j = start; j < end; j++) energy += pcm[j] ** 2;
    return Math.sqrt(energy / (end - start));
  });
  const peak = Math.max(...values);
  if (!(peak > 30 && pcm.length > 6000)) throw new Error("Silent clip " + file);
  return [
    +(pcm.length / 16000).toFixed(2),
    values.map((v) => String.fromCharCode(65 + Math.round(25 * (v / peak) ** 0.65))).join(""),
  ];
}
try {
  for (const lang of [...Object.keys(packs), "live"]) {
    const dest = join(root, "assets", "voices", lang === "zh" ? "" : lang);
    const tracks = [];
    if (lang === "live") {
      const rooms = src("live-content");
      for (const [prefix, group] of [
        ["movie", "movies"],
        ["extra", "extras"],
      ]) {
        for (const [i, row] of rooms.zh[group].entries()) {
          for (let j = 0; j < row.length - 1; j++) {
            const source = j % 2 ? "zh" : "en";
            const voice = packs[source][j % 2 ? 0 : i % 2];
            tracks.push([prefix + "-" + i + "-" + j, rooms[source][group][i][j + 1], voice, 168]);
          }
        }
      }
    } else {
      const lines = src("threads" + (lang === "zh" ? "" : "." + lang));
      for (const [i, a] of lines.entries())
        for (const [j, text] of a.slice(2).entries()) {
          if (topics[i].audio !== lang) continue;
          const who = ([0, 1, 0, 2, 3][j] + (i % 3)) % 4;
          tracks.push([i + "-" + j, text, packs[lang][who], [174, 183, 168, 179][who]]);
        }
    }
    mkdirSync(dest, { recursive: true });
    const shapes = {};
    for (const [id, text, voice, rate] of tracks) {
      const file = join(dest, id + ".mp3");
      if (!existsSync(file) || process.argv.includes("--refresh")) {
        const raw = join(temp, "clip.aiff");
        execFileSync("say", ["-v", voice, "-r", String(rate), "-o", raw, text]);
        encode(
          "-i",
          raw,
          "-af",
          "highpass=f=70,loudnorm=I=-18:LRA=7:TP=-2",
          "-ar",
          "24000",
          "-ac",
          "1",
          "-b:a",
          "48k",
          "-map_metadata",
          "-1",
          file,
        );
      }
      shapes[id] = profile(file);
      if (process.env.VC_PREVIEW) {
        const dir = join(process.env.VC_PREVIEW, lang);
        mkdirSync(dir, { recursive: true });
        encode(
          "-i",
          file,
          "-ar",
          "16000",
          "-ac",
          "1",
          "-c:a",
          "libopus",
          "-application",
          "voip",
          "-b:a",
          process.env.VC_BITRATE || "9600",
          "-frame_duration",
          "60",
          "-vbr",
          "constrained",
          "-map_metadata",
          "-1",
          join(dir, id + ".ogg"),
        );
      }
    }
    writeFileSync(join(dest, "selected.json"), JSON.stringify(shapes));
    console.log(
      lang,
      tracks.length,
      "clips",
      Math.round(Object.values(shapes).reduce((s, a) => s + a[0], 0)),
      "seconds",
    );
  }
} finally {
  rmSync(temp, { recursive: true, force: true });
}
