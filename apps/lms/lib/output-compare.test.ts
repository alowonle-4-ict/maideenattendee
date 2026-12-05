import assert from "node:assert/strict";
import { test } from "node:test";

import { outputsMatch, scoreFromTests } from "./output-compare.ts";

test("trim ignores trailing spaces, blank end lines and Windows newlines", () => {
  assert.equal(outputsMatch("Hello, Ada!  \n\n", "Hello, Ada!", "trim"), true);
  assert.equal(outputsMatch("1\r\n2\r\n", "1\n2", "trim"), true);
  assert.equal(outputsMatch("1 2", "1  2", "trim"), false, "inner spacing still matters");
  assert.equal(outputsMatch("hello", "Hello", "trim"), false, "case matters");
});

test("exact only forgives newline style", () => {
  assert.equal(outputsMatch("42\n", "42\n", "exact"), true);
  assert.equal(outputsMatch("42\r\n", "42\n", "exact"), true);
  assert.equal(outputsMatch("42", "42\n", "exact"), false);
});

test("float compares numbers within tolerance, words exactly", () => {
  assert.equal(outputsMatch("3.1415927", "3.14159265", "float", 1e-6), true);
  assert.equal(outputsMatch("3.14", "3.14159265", "float", 1e-6), false);
  assert.equal(outputsMatch("area 12.5000001\n", "area 12.5", "float", 1e-6), true);
  assert.equal(outputsMatch("Area 12.5", "area 12.5", "float"), false);
  assert.equal(outputsMatch("1 2", "1 2 3", "float"), false);
});

test("score is weighted by test case", () => {
  assert.equal(scoreFromTests([{ passed: true, weight: 1 }, { passed: false, weight: 1 }]), 0.5);
  assert.equal(scoreFromTests([{ passed: true, weight: 3 }, { passed: false, weight: 1 }]), 0.75);
  assert.equal(scoreFromTests([]), 0);
});
