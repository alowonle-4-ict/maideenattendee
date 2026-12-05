import assert from "node:assert/strict";
import { test } from "node:test";

import { parseCodingFields, type CodingFields } from "./coding-input.ts";

const base: CodingFields = {
  languages: ["python"],
  starter: "",
  compareMode: "trim",
  tolerance: "",
  timeLimitMs: "",
  cases: [
    { input: "Ada", expected: "Hello, Ada!", hidden: false },
    { input: "Tunde", expected: "Hello, Tunde!", hidden: true },
  ],
};

test("valid question with defaults", () => {
  const parsed = parseCodingFields(base);
  assert.ok(parsed.ok);
  assert.deepEqual(parsed.languages, ["python"]);
  assert.equal(parsed.timeLimitMs, 2000);
  assert.equal(parsed.floatTolerance, null);
  assert.deepEqual(parsed.starterCode, {});
  assert.equal(parsed.cases.length, 2);
});

test("empty rows are dropped, unknown languages ignored, starter kept", () => {
  const parsed = parseCodingFields({
    ...base,
    languages: ["python", "cobol", "python", "java"],
    starter: "print('hi')",
    cases: [...base.cases, { input: "", expected: "", hidden: false }],
  });
  assert.ok(parsed.ok);
  assert.deepEqual(parsed.languages, ["python", "java"]);
  assert.deepEqual(parsed.starterCode, { python: "print('hi')" });
  assert.equal(parsed.cases.length, 2);
});

test("rejects missing pieces with a helpful message", () => {
  assert.equal(parseCodingFields({ ...base, languages: [] }).ok, false);
  assert.equal(parseCodingFields({ ...base, compareMode: "fuzzy" }).ok, false);
  assert.equal(parseCodingFields({ ...base, cases: [] }).ok, false);
  assert.equal(parseCodingFields({ ...base, cases: [{ input: "x", expected: "", hidden: false }] }).ok, false);
  assert.equal(parseCodingFields({ ...base, timeLimitMs: "50" }).ok, false);
  const allHidden = parseCodingFields({ ...base, cases: base.cases.map((c) => ({ ...c, hidden: true })) });
  assert.equal(allHidden.ok, false, "needs a visible sample");
});

test("float mode gets a default tolerance", () => {
  const parsed = parseCodingFields({ ...base, compareMode: "float" });
  assert.ok(parsed.ok);
  assert.equal(parsed.floatTolerance, 1e-6);
  assert.equal(parseCodingFields({ ...base, compareMode: "float", tolerance: "-1" }).ok, false);
});
