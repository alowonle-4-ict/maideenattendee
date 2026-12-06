import assert from "node:assert/strict";
import { test } from "node:test";

import { attentionCsv, median, needsAttention, type ProgressStudent } from "./progress-report-calc.ts";

const NOW = Date.parse("2026-12-10T12:00:00Z");
const daysAgo = (d: number) => new Date(NOW - d * 86_400_000).toISOString();
const student = (name: string, extra: Partial<ProgressStudent> = {}): ProgressStudent => ({
  id: name,
  name,
  matric: null,
  email: `${name}@x`,
  enrolledAt: daysAgo(30),
  lessonCount: 10,
  progressPercent: 80,
  lastActivity: daysAgo(1),
  missedTitles: [],
  total: 75,
  letter: "A",
  ...extra,
});

test("median", () => {
  assert.equal(median([]), 0);
  assert.equal(median([10, 30, 20]), 20);
  assert.equal(median([10, 20, 30, 40]), 25);
});

test("students doing fine aren't listed", () => {
  assert.deepEqual(needsAttention([student("Ada"), student("Bola")], NOW), []);
});

test("not started only after a week enrolled", () => {
  const rows = needsAttention(
    [student("New", { lastActivity: null, progressPercent: 0, enrolledAt: daysAgo(2), total: null, letter: null }), student("Idle", { lastActivity: null, progressPercent: 0, total: null, letter: null })],
    NOW,
  );
  assert.deepEqual(rows.map((r) => [r.name, r.level, r.flags.map((f) => f.kind)]), [["Idle", "high", ["not_started"]]]);
});

test("inactive and behind the class", () => {
  const rows = needsAttention([student("A"), student("B"), student("Slow", { progressPercent: 20, lastActivity: daysAgo(20) })], NOW);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].level, "medium");
  assert.deepEqual(rows[0].flags.map((f) => f.text), ["No activity for 20 days", "Behind on lessons: 20% done (class median 80%)"]);
});

test("missed work and failing raise the level; high comes first", () => {
  const rows = needsAttention(
    [
      student("One missed", { missedTitles: ["Quiz 1"] }),
      student("Two missed", { missedTitles: ["Quiz 1", "Essay"] }),
      student("Failing", { total: 32.5, letter: "F" }),
    ],
    NOW,
  );
  assert.deepEqual(rows.map((r) => [r.name, r.level]), [["Failing", "high"], ["Two missed", "high"], ["One missed", "medium"]]);
  assert.equal(rows[1].flags[0].text, "Missed 2 items: Quiz 1, Essay");
  assert.equal(rows[0].flags[0].text, "Failing: 32.5% (F)");
});

test("CSV lists the reasons", () => {
  const csv = attentionCsv(needsAttention([student("Tunde", { missedTitles: ["Quiz 1"], lastActivity: daysAgo(15) })], NOW));
  const lines = csv.split("\r\n");
  assert.match(lines[0], /"Name","Matric number","Email","Attention","Reasons"/);
  assert.match(lines[1], /"Tunde",.*"Medium","No activity for 15 days; Missed 1 item: Quiz 1"/);
});
