import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
const createTracker = runInNewContext(
  readFileSync(new URL("../src/turns.js", import.meta.url), "utf8") + "\ncreateTurnTracker",
);
const result = [];
const tracker = createTracker({
  begin(speaker, time) {
    const line = { speaker, time, n: 0, closed: false };
    result.push(line);
    return line;
  },
  chunk(row, pcm, rms) {
    assert.ok(!row.closed);
    if (rms > 0.02) row.n++;
  },
  finish(row) {
    assert.ok(!row.closed);
    row.closed = true;
  },
});
const audio = new Float32Array(320).fill(0.12),
  silence = new Float32Array(320);
let time = 0;
function talk(n, a, b) {
  for (let i = 0; i < n; i++) {
    tracker.push("A", a ? audio : silence, time);
    tracker.push("B", b ? audio : silence, time);
    time += 20;
  }
}
talk(6, 0, 0);
talk(1, 1, 0);
talk(10, 0, 0);
assert.equal(result.length, 0);
talk(17, 1, 0);
talk(12, 1, 1);
assert.equal(result.length, 2);
assert.ok(result.every((t) => !t.closed));
talk(8, 0, 1);
talk(10, 1, 1);
talk(8, 1, 0);
talk(9, 1, 1);
talk(32, 0, 0);
assert.equal(result.map((x) => x.speaker).join(""), "ABAB");
assert.deepEqual(
  result.map((x) => x.n),
  [29, 30, 27, 9],
);
assert.ok(result.every((t) => t.closed));
talk(2, 0, 1);
tracker.close("B");
assert.ok(result[4].closed);
talk(20, 1, 0);
talk(4, 0, 0);
talk(15, 1, 0);
tracker.close();
assert.equal(result.length, 6);
assert.equal(result[5].n, 35);
console.log("Overlap, short pauses, interruption order and mute segmentation passed.");
