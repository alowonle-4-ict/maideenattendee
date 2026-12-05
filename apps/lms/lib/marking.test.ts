import assert from "node:assert/strict";
import { test } from "node:test";

import { attemptTotals, parseMarks } from "./marking.ts";

test("blank stays unmarked, numbers round to quarter marks, feedback trimmed", () => {
  const parsed = parseMarks([
    { questionId: "q1", points: 5, score: "3.6", feedback: "  Good structure.  " },
    { questionId: "q2", points: 2, score: "", feedback: "" },
    { questionId: "q3", points: 1, score: "0", feedback: "" },
  ]);
  assert.ok(parsed.ok);
  assert.deepEqual(parsed.marks, [
    { questionId: "q1", score: 3.5, feedback: "Good structure." },
    { questionId: "q2", score: null, feedback: null },
    { questionId: "q3", score: 0, feedback: null },
  ]);
});

test("rejects out-of-range or non-numeric marks", () => {
  assert.equal(parseMarks([{ questionId: "q", points: 5, score: "6", feedback: "" }]).ok, false);
  assert.equal(parseMarks([{ questionId: "q", points: 5, score: "-1", feedback: "" }]).ok, false);
  assert.equal(parseMarks([{ questionId: "q", points: 5, score: "five", feedback: "" }]).ok, false);
});

test("totals add marked scores and report completeness", () => {
  assert.deepEqual(attemptTotals([2, 0.5, 1]), { score: 3.5, complete: true });
  assert.deepEqual(attemptTotals([2, null]), { score: 2, complete: false });
  assert.deepEqual(attemptTotals([]), { score: 0, complete: true });
});
