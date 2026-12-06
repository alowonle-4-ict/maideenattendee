import assert from "node:assert/strict";
import { test } from "node:test";

import { dueLabel, dueSoon, type DueCandidate, type DueProgress } from "./due-soon-calc.ts";

const NOW = Date.parse("2026-12-10T12:00:00Z");
const at = (hours: number) => new Date(NOW + hours * 3600_000).toISOString();
const base = { courseId: "c1", courseCode: "CSC301" };
const assignment = (id: string, deadline: string | null, allowLate = true): DueCandidate => ({ ...base, id, kind: "assignment", title: id, deadline, allowLate });
const quiz = (id: string, deadline: string | null, opensAt: string | null = null): DueCandidate => ({ ...base, id, kind: "quiz", title: id, deadline, opensAt });
const none = new Map<string, DueProgress>();

test("lists work due in the next 7 days, soonest first", () => {
  const items = dueSoon([assignment("later", at(72)), quiz("sooner", at(5)), assignment("far", at(24 * 8))], none, NOW);
  assert.deepEqual(items.map((i) => i.id), ["sooner", "later"]);
  assert.equal(items[0].days, 0);
  assert.equal(items[1].days, 3);
});

test("leaves out work with no deadline and finished work", () => {
  const progress = new Map<string, DueProgress>([["done", "done"]]);
  assert.deepEqual(dueSoon([assignment("none", null), assignment("done", at(5))], progress, NOW), []);
});

test("an unfinished quiz attempt stays listed as in progress", () => {
  const items = dueSoon([quiz("q", at(5))], new Map([["q", "in_progress"]]), NOW);
  assert.equal(items[0].inProgress, true);
});

test("overdue assignments that accept late work come first, for up to 14 days", () => {
  const items = dueSoon(
    [assignment("soon", at(5)), assignment("late", at(-50)), assignment("closed", at(-5), false), assignment("ancient", at(-24 * 15))],
    none,
    NOW,
  );
  assert.deepEqual(items.map((i) => [i.id, i.state]), [["late", "overdue"], ["soon", "due_soon"]]);
  assert.equal(items[0].days, -2);
});

test("closed quizzes and quizzes that haven't opened are left out", () => {
  assert.deepEqual(dueSoon([quiz("closed", at(-1)), quiz("not open", at(48), at(24))], none, NOW), []);
  assert.equal(dueSoon([quiz("open", at(48), at(-24))], none, NOW).length, 1);
});

test("labels", () => {
  assert.equal(dueLabel({ state: "due_soon", days: 0 }), "Due within a day");
  assert.equal(dueLabel({ state: "due_soon", days: 1 }), "Due in 1 day");
  assert.equal(dueLabel({ state: "due_soon", days: 4 }), "Due in 4 days");
  assert.equal(dueLabel({ state: "overdue", days: -0 }), "Overdue");
  assert.equal(dueLabel({ state: "overdue", days: -3 }), "3 days overdue");
});
