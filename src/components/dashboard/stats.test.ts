import assert from "node:assert/strict";
import { computeStats, heatmapWeeks } from "./stats";

const now = new Date(2026, 11, 8, 20, 0); // Tue 8 Dec 2026
const at = (day: number, words: number, duration_ms = 0) => ({
  timestamp: new Date(2026, 11, day, 12).getTime() / 1000,
  words,
  duration_ms,
  language: "ru",
});

// Streak: 6, 7 (today has none yet) → 2; record: 1,2,3 → 3.
let s = computeStats(
  [at(1, 10), at(2, 10), at(3, 10), at(6, 10), at(7, 10)],
  now,
);
assert.equal(s.streak, 2);
assert.equal(s.record, 3);
assert.equal(s.totalWords, 50);

// Pace from timed rows only: 120 words in 60 s → 120 wpm.
s = computeStats([at(8, 120, 60_000), at(8, 30)], now);
assert.equal(s.wpm, 120);
assert.equal(s.streak, 1);
assert.equal(s.speechMinutes, 150 / 120);

// Week change: this week 150 vs last week 100 → +50%.
s = computeStats([at(8, 150), at(1, 100)], now); // 1 Dec is 7 days ago
assert.equal(s.weekChange, 50);

const weeks = heatmapWeeks(now);
assert.equal(weeks.length, 26);
assert.equal(weeks[25][0].getDay(), 1); // Monday
assert.equal(weeks[25][1].getDate(), 8); // today is in the last column

console.log("stats.test.ts: ok");
