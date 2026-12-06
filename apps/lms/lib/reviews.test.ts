import assert from "node:assert/strict";
import { test } from "node:test";

import { ratingsLabel, starFill, summarizeRating } from "./reviews.ts";

test("no ratings yet", () => {
  assert.equal(summarizeRating(null), null);
  assert.equal(summarizeRating({ average: null, total: 0, stars1: 0, stars2: 0, stars3: 0, stars4: 0, stars5: 0 }), null);
});

test("rating summary from the database row", () => {
  const s = summarizeRating({ average: "4.3", total: 3, stars1: 0, stars2: 0, stars3: 0, stars4: 2, stars5: 1 })!;
  assert.equal(s.average, 4.3);
  assert.deepEqual(s.bars.map((b) => b.stars), [5, 4, 3, 2, 1]);
  assert.deepEqual(s.bars.map((b) => b.percent), [33, 67, 0, 0, 0]);
});

test("star fill and labels", () => {
  assert.deepEqual(starFill(4.3).map((f) => Math.round(f * 10) / 10), [1, 1, 1, 1, 0.3]);
  assert.deepEqual(starFill(0), [0, 0, 0, 0, 0]);
  assert.deepEqual(starFill(5), [1, 1, 1, 1, 1]);
  assert.equal(ratingsLabel(1), "1 rating");
  assert.equal(ratingsLabel(1200), "1,200 ratings");
});
