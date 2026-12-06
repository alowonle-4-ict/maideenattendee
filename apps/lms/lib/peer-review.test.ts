import assert from "node:assert/strict";
import { test } from "node:test";

import { parseCriteria, readScores, scoreLabel, summarize } from "./peer-review.ts";

test("criteria come one per line, tidied and capped at 10", () => {
  assert.deepEqual(parseCriteria("  Clarity  \r\n\nUse of   evidence\n"), ["Clarity", "Use of evidence"]);
  assert.equal(parseCriteria(Array.from({ length: 15 }, (_, i) => `C${i}`).join("\n")).length, 10);
  assert.equal(parseCriteria("x".repeat(300))[0].length, 200);
  assert.deepEqual(parseCriteria("   \n  "), []);
});

test("scores are averaged per criterion and overall", () => {
  const s = summarize([[4, 3], [5, 2], null, [1]], 2);
  assert.deepEqual(s.perCriterion, [4.5, 2.5]);
  assert.equal(s.overall, 3.5);
  assert.equal(s.count, 2, "unfinished and malformed reviews are ignored");
  assert.deepEqual(summarize([], 3), { perCriterion: [null, null, null], overall: null, count: 0 });
});

test("score labels", () => {
  assert.equal(scoreLabel(3.5), "3.5 / 5");
  assert.equal(scoreLabel(null), "—");
});

test("form scores need a 1-5 value for every criterion", () => {
  const form = new Map<string, string>([["score-0", "4"], ["score-1", "5"]]);
  assert.deepEqual(readScores((k) => form.get(k), 2), [4, 5]);
  assert.equal(readScores((k) => form.get(k), 3), null);
  form.set("score-1", "6");
  assert.equal(readScores((k) => form.get(k), 2), null);
  form.set("score-1", "2.5");
  assert.equal(readScores((k) => form.get(k), 2), null);
});
