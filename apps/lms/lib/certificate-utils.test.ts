import assert from "node:assert/strict";
import { test } from "node:test";

import { certificateCode, certificateProgress, formatCode, pdfSafeText } from "./certificate-utils.ts";

const quiz = (over: Partial<Parameters<typeof certificateProgress>[2][number]> = {}) => ({
  quizId: "q1",
  title: "Week 1 check",
  passMark: 50,
  bestPercent: 80,
  ...over,
});

test("eligible when every lesson is done and every quiz passed", () => {
  const p = certificateProgress(["a", "b"], new Set(["a", "b"]), [quiz()]);
  assert.equal(p.eligible, true);
  assert.deepEqual(p.missing, []);
  assert.equal(p.quizzesPassed, 1);
});

test("lists missing lessons and quizzes", () => {
  const p = certificateProgress(["a", "b", "c"], new Set(["a"]), [
    quiz({ bestPercent: null }),
    quiz({ quizId: "q2", title: "Final", passMark: 70, bestPercent: 60 }),
  ]);
  assert.equal(p.eligible, false);
  assert.deepEqual(p.missing, [
    "Complete 2 more lessons",
    'Get a marked attempt on "Week 1 check"',
    'Reach the pass mark (70%) on "Final"',
  ]);
});

test("a quiz without a pass mark only needs a marked attempt", () => {
  assert.equal(certificateProgress([], new Set(), [quiz({ passMark: null, bestPercent: 10 })]).eligible, true);
  assert.equal(certificateProgress([], new Set(), [quiz({ passMark: null, bestPercent: null })]).eligible, false);
});

test("exactly the pass mark counts as passed", () => {
  assert.equal(certificateProgress([], new Set(), [quiz({ passMark: 50, bestPercent: 50 })]).eligible, true);
});

test("an empty course never qualifies", () => {
  const p = certificateProgress([], new Set(), []);
  assert.equal(p.eligible, false);
  assert.equal(p.missing.length, 1);
});

test("codes are 12 readable characters and format in groups of four", () => {
  const code = certificateCode();
  assert.match(code, /^[A-HJ-NP-Z2-9]{12}$/);
  assert.equal(certificateCode(() => 0), "AAAAAAAAAAAA");
  assert.equal(formatCode("K7Q2M9XR4TBD"), "K7Q2-M9XR-4TBD");
});

test("names keep their letters in the PDF's built-in fonts", () => {
  assert.equal(pdfSafeText("Adébáyọ̀ Ọláṣeùn"), "Adébáyo Oláseùn");
  assert.equal(pdfSafeText("Ngozi Eze · CSC301"), "Ngozi Eze · CSC301");
  assert.equal(pdfSafeText("Chukwuemeka Nwọsụ"), "Chukwuemeka Nwosu");
  assert.equal(pdfSafeText("李"), "?");
});
