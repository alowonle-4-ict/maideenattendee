import assert from "node:assert/strict";
import { test } from "node:test";

import { buildMarkingRequest, normaliseSuggestion } from "./ai-marking-utils.ts";

test("request wraps the answer in tags and includes guide and maximum", () => {
  const text = buildMarkingRequest({
    question: "Explain a stack.",
    guide: "1 mark: LIFO",
    maxPoints: 4,
    answer: "  Last in, first out.  ",
  });
  assert.match(text, /Maximum marks: 4/);
  assert.match(text, /Marking guide:\n1 mark: LIFO/);
  assert.match(text, /<student_answer>\nLast in, first out.\n<\/student_answer>/);
});

test("missing guide is stated, not left blank", () => {
  const text = buildMarkingRequest({ question: "Q", guide: "  ", maxPoints: 2, answer: "A" });
  assert.match(text, /No marking guide was given/);
});

test("scores are clamped to the range and rounded to quarter marks", () => {
  assert.equal(normaliseSuggestion({ score: 3.6, feedback: "ok", rationale: "r" }, 4)?.score, 3.5);
  assert.equal(normaliseSuggestion({ score: 99, feedback: "ok", rationale: "" }, 4)?.score, 4, "never above max");
  assert.equal(normaliseSuggestion({ score: -2, feedback: "ok", rationale: "" }, 4)?.score, 0, "never below 0");
  assert.equal(normaliseSuggestion({ score: "2", feedback: "ok", rationale: "" }, 4)?.score, 2);
});

test("unusable output is rejected", () => {
  assert.equal(normaliseSuggestion(null, 4), null);
  assert.equal(normaliseSuggestion({ score: "lots", feedback: "ok" }, 4), null);
  assert.equal(normaliseSuggestion({ score: 2, feedback: "  " }, 4), null);
});
