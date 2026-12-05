import assert from "node:assert/strict";
import { test } from "node:test";

import { gradeFraction } from "./grading.ts";
import { describeKey, parseQuestionFields } from "./question-input.ts";

test("single choice: star marks the answer, ids follow line order", () => {
  const parsed = parseQuestionFields("single_choice", { options: "Lagos\n*Abuja\n\n  Kano  " });
  assert.ok(parsed.ok);
  assert.deepEqual(parsed.content.options, [
    { id: "a", text: "Lagos" },
    { id: "b", text: "Abuja" },
    { id: "c", text: "Kano" },
  ]);
  assert.deepEqual(parsed.key, { correct: "b" });
  // The stored key works with the grader.
  assert.equal(gradeFraction("single_choice", parsed.key, { choice: "b" }), 1);
});

test("single choice rejects zero or several correct options", () => {
  assert.equal(parseQuestionFields("single_choice", { options: "A\nB" }).ok, false);
  assert.equal(parseQuestionFields("single_choice", { options: "*A\n*B" }).ok, false);
  assert.equal(parseQuestionFields("single_choice", { options: "*A" }).ok, false, "needs two options");
  assert.equal(parseQuestionFields("single_choice", { options: "*A\na" }).ok, false, "duplicate text");
  assert.equal(parseQuestionFields("single_choice", { options: "*\nB" }).ok, false, "empty option");
});

test("multiple choice keeps every starred option", () => {
  const parsed = parseQuestionFields("multiple_choice", { options: "*2\n3\n*5\n*7\n9" });
  assert.ok(parsed.ok);
  assert.deepEqual(parsed.key, { correct: ["a", "c", "d"] });
  assert.equal(describeKey("multiple_choice", parsed.content, parsed.key), "Answers: 2, 5, 7");
});

test("true/false, short answer and numeric", () => {
  const tf = parseQuestionFields("true_false", { correct: "false" });
  assert.ok(tf.ok);
  assert.deepEqual(tf.key, { correct: false });
  assert.equal(parseQuestionFields("true_false", {}).ok, false);

  const sa = parseQuestionFields("short_answer", { accepted: "photosynthesis\n Photo-synthesis ", caseSensitive: false });
  assert.ok(sa.ok);
  assert.deepEqual(sa.key, { accepted: ["photosynthesis", "Photo-synthesis"], caseSensitive: false });
  assert.equal(parseQuestionFields("short_answer", { accepted: "  " }).ok, false);

  const num = parseQuestionFields("numeric", { value: "9.81", tolerance: "0.05" });
  assert.ok(num.ok);
  assert.deepEqual(num.key, { value: 9.81, tolerance: 0.05 });
  assert.deepEqual((parseQuestionFields("numeric", { value: "3" }) as { key: unknown }).key, { value: 3, tolerance: 0 });
  assert.equal(parseQuestionFields("numeric", { value: "abc" }).ok, false);
  assert.equal(parseQuestionFields("numeric", { value: "1", tolerance: "-1" }).ok, false);
});
