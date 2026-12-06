import assert from "node:assert/strict";
import { test } from "node:test";

import { gradeStudent, letterGrade, type GradeItem } from "./gradebook-calc.ts";

const NOW = Date.parse("2026-12-10T12:00:00Z");
const past = "2026-12-01T12:00:00Z";
const future = "2026-12-20T12:00:00Z";
const items: GradeItem[] = [
  { id: "q1", kind: "quiz", title: "Quiz 1", deadline: past },
  { id: "q2", kind: "quiz", title: "Quiz 2", deadline: future },
  { id: "a1", kind: "assignment", title: "Essay", deadline: past },
  { id: "a2", kind: "assignment", title: "Project", deadline: null },
];
const weights = { quiz: 40, assignment: 60 };

test("weighted total from quiz and assignment averages", () => {
  const g = gradeStudent(items, {
    q1: { state: "marked", percent: 80 },
    q2: { state: "marked", percent: 60 },
    a1: { state: "marked", percent: 70 },
    a2: { state: "marked", percent: 90 },
  }, weights, NOW);
  assert.equal(g.quizPercent, 70);
  assert.equal(g.assignmentPercent, 80);
  assert.equal(g.total, 76); // 70 × 0.4 + 80 × 0.6
  assert.equal(g.letter, "A");
});

test("missing work counts as 0 only after its deadline; pending doesn't count", () => {
  const g = gradeStudent(items, { q2: { state: "pending" }, a2: { state: "marked", percent: 50 } }, weights, NOW);
  assert.equal(g.cells.q1.state, "missing");
  assert.equal(g.cells.q2.state, "pending");
  assert.equal(g.cells.a1.state, "missing");
  assert.equal(g.quizPercent, 0); // only q1 counts, as 0
  assert.equal(g.assignmentPercent, 25); // (0 + 50) / 2
  assert.equal(g.total, 15);
  assert.equal(g.letter, "F");
});

test("nothing due yet means no total", () => {
  const g = gradeStudent([{ id: "a2", kind: "assignment", title: "P", deadline: null }], {}, weights, NOW);
  assert.equal(g.cells.a2.state, "not_due");
  assert.equal(g.total, null);
  assert.equal(g.letter, null);
});

test("only one kind counted: the total is that kind's average", () => {
  const g = gradeStudent(items.slice(0, 2), { q1: { state: "marked", percent: 65 } }, weights, NOW);
  assert.equal(g.assignmentPercent, null);
  assert.equal(g.total, 65);
  assert.equal(g.letter, "B");
});

test("Nigerian 5-point letter grades", () => {
  assert.deepEqual([70, 69.9, 60, 50, 45, 40, 39.9].map(letterGrade), ["A", "B", "B", "C", "D", "E", "F"]);
});
