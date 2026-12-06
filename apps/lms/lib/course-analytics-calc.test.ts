import assert from "node:assert/strict";
import { test } from "node:test";

import { assignmentStats, biggestDrop, lessonFunnel, quizStats, weekLabel, weekStart, weeklyCounts } from "./course-analytics-calc.ts";

test("weeks start on Monday in Lagos time", () => {
  assert.equal(weekStart("2026-12-09T12:00:00Z"), "2026-12-07"); // Wednesday
  assert.equal(weekStart("2026-12-07T00:30:00Z"), "2026-12-07"); // Monday 01:30 Lagos
  assert.equal(weekStart("2026-12-06T23:30:00Z"), "2026-12-07"); // Sunday UTC but Monday 00:30 Lagos
  assert.equal(weekStart("2026-12-06T22:30:00Z"), "2026-11-30"); // Sunday 23:30 Lagos
  assert.equal(weekLabel("2026-12-07"), "7 Dec");
});

test("weekly counts include empty weeks and ignore older dates", () => {
  const now = Date.parse("2026-12-09T12:00:00Z");
  const w = weeklyCounts(["2026-12-08T10:00:00Z", "2026-12-01T10:00:00Z", "2026-12-02T10:00:00Z", "2026-01-01T00:00:00Z", null], 3, now);
  assert.deepEqual(w, [
    { week: "2026-11-23", count: 0 },
    { week: "2026-11-30", count: 2 },
    { week: "2026-12-07", count: 1 },
  ]);
});

test("the lesson funnel shows reach and drop-off in order", () => {
  const lessons = [
    { id: "a", title: "Intro", section: "W1" },
    { id: "b", title: "Arrays", section: "W1" },
    { id: "c", title: "Lists", section: "W2" },
  ];
  const steps = lessonFunnel(lessons, new Map([["a", 10], ["b", 8], ["c", 3]]), 10);
  assert.deepEqual(steps.map((s) => [s.percent, s.drop]), [[100, 0], [80, 20], [30, 50]]);
  assert.equal(biggestDrop(steps)?.id, "c");
  assert.equal(biggestDrop(lessonFunnel(lessons, new Map([["a", 20], ["b", 20], ["c", 19]]), 20)), null, "small dips aren't flagged");
  assert.deepEqual(lessonFunnel(lessons, new Map(), 0).map((s) => s.percent), [0, 0, 0]);
});

test("quiz stats use each student's best attempt", () => {
  const stats = quizStats(
    [{ id: "q", title: "Quiz 1", passMark: 50 }, { id: "r", title: "Quiz 2", passMark: null }],
    [
      { assessmentId: "q", studentId: "s1", score: 4, maxScore: 10 },
      { assessmentId: "q", studentId: "s1", score: 8, maxScore: 10 },
      { assessmentId: "q", studentId: "s2", score: 3, maxScore: 10 },
      { assessmentId: "q", studentId: "s3", score: null, maxScore: 10 },
    ],
    4,
  );
  assert.deepEqual(stats[0], { id: "q", title: "Quiz 1", attempted: 2, attemptRate: 50, averagePercent: 55, passMark: 50, passRate: 50 });
  assert.deepEqual(stats[1], { id: "r", title: "Quiz 2", attempted: 0, attemptRate: 0, averagePercent: null, passMark: null, passRate: null });
});

test("assignment stats", () => {
  const [a] = assignmentStats(
    [{ id: "a", title: "Essay", maxPoints: 20, dueAt: null }],
    [
      { assignmentId: "a", isLate: false, score: 10 },
      { assignmentId: "a", isLate: true, score: 20 },
      { assignmentId: "a", isLate: false, score: null },
    ],
    6,
  );
  assert.deepEqual(a, { id: "a", title: "Essay", dueAt: null, submitted: 3, submitRate: 50, onTimeRate: 67, averagePercent: 75, marked: 2 });
});
