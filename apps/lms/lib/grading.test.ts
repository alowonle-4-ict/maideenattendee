import assert from "node:assert/strict";
import { test } from "node:test";

import { gradeFraction, gradePoints, isAutoGraded, shuffle } from "./grading.ts";

test("single choice: only the correct option scores", () => {
  const key = { correct: "b" };
  assert.equal(gradeFraction("single_choice", key, { choice: "b" }), 1);
  assert.equal(gradeFraction("single_choice", key, { choice: "a" }), 0);
  assert.equal(gradeFraction("single_choice", key, {}), 0);
  assert.equal(gradeFraction("single_choice", key, null), 0);
});

test("multiple choice: partial credit, wrong picks cancel right ones", () => {
  const key = { correct: ["a", "c"] };
  assert.equal(gradeFraction("multiple_choice", key, { choices: ["a", "c"] }), 1);
  assert.equal(gradeFraction("multiple_choice", key, { choices: ["a"] }), 0.5);
  assert.equal(gradeFraction("multiple_choice", key, { choices: ["a", "b"] }), 0);
  assert.equal(gradeFraction("multiple_choice", key, { choices: ["a", "b", "c", "d"] }), 0, "picking everything");
  assert.equal(gradeFraction("multiple_choice", key, { choices: ["b", "d"] }), 0, "never negative");
  assert.equal(gradeFraction("multiple_choice", key, { choices: [] }), 0);
});

test("true/false needs a real boolean", () => {
  assert.equal(gradeFraction("true_false", { correct: false }, { value: false }), 1);
  assert.equal(gradeFraction("true_false", { correct: false }, { value: true }), 0);
  assert.equal(gradeFraction("true_false", { correct: true }, {}), 0);
});

test("short answer: trims, collapses spaces, case-insensitive by default", () => {
  const key = { accepted: ["Abuja", "FCT Abuja"] };
  assert.equal(gradeFraction("short_answer", key, { text: "  abuja " }), 1);
  assert.equal(gradeFraction("short_answer", key, { text: "fct   ABUJA" }), 1);
  assert.equal(gradeFraction("short_answer", key, { text: "Lagos" }), 0);
  assert.equal(gradeFraction("short_answer", key, { text: "   " }), 0);
  assert.equal(gradeFraction("short_answer", { accepted: ["NaCl"], caseSensitive: true }, { text: "nacl" }), 0);
  assert.equal(gradeFraction("short_answer", { accepted: ["NaCl"], caseSensitive: true }, { text: "NaCl" }), 1);
});

test("numeric: exact or within tolerance, ignores float noise", () => {
  assert.equal(gradeFraction("numeric", { value: 0.3 }, { value: 0.1 + 0.2 }), 1);
  assert.equal(gradeFraction("numeric", { value: 9.81, tolerance: 0.05 }, { value: 9.8 }), 1);
  assert.equal(gradeFraction("numeric", { value: 9.81, tolerance: 0.05 }, { value: 9.7 }), 0);
  assert.equal(gradeFraction("numeric", { value: 42 }, { value: Number.NaN }), 0);
  assert.equal(gradeFraction("numeric", { value: 42 }, {}), 0);
});

test("points are scaled and rounded to two decimals", () => {
  assert.equal(gradePoints("multiple_choice", { correct: ["a", "b", "c"] }, { choices: ["a"] }, 2), 0.67);
  assert.equal(gradePoints("single_choice", { correct: "a" }, { choice: "a" }, 5), 5);
});

test("isAutoGraded excludes types that need a human", () => {
  assert.equal(isAutoGraded("numeric"), true);
  assert.equal(isAutoGraded("essay"), false);
  assert.equal(isAutoGraded("coding"), false);
});

test("shuffle keeps every item and is deterministic with a fixed source", () => {
  const items = ["a", "b", "c", "d", "e"];
  const result = shuffle(items, () => 0);
  assert.deepEqual([...result].sort(), items);
  assert.deepEqual(shuffle(items, () => 0), result);
  assert.deepEqual(items, ["a", "b", "c", "d", "e"], "input unchanged");
});
