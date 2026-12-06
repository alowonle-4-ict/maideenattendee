import assert from "node:assert/strict";
import { test } from "node:test";

import { computeBadges, mergeStored, type BadgeInput } from "./badges.ts";

const base: BadgeInput = {
  sections: [
    { id: "s1", title: "Week 1" },
    { id: "s2", title: "Week 2" },
    { id: "empty", title: "Coming soon" },
  ],
  lessons: [
    { id: "a", section_id: "s1" },
    { id: "b", section_id: "s1" },
    { id: "c", section_id: "s2" },
  ],
  completedAt: new Map(),
  quizzes: [],
  attempts: [],
  assignments: [],
  submissions: [],
};
const find = (list: ReturnType<typeof computeBadges>, key: string) => list.find((b) => b.key === key);

test("a new student has lesson badges to earn, none earned", () => {
  const b = computeBadges(base);
  assert.deepEqual(b.map((x) => x.key), ["first-lesson", "section:s1", "section:s2", "course-complete"], "no badge for empty sections, quizzes or assignments");
  assert.ok(b.every((x) => !x.earned && x.earnedAt === null));
  assert.deepEqual([find(b, "section:s1")?.done, find(b, "section:s1")?.total], [0, 2]);
});

test("lesson badges are earned with the date of the lesson that completed them", () => {
  const completedAt = new Map([
    ["b", "2026-12-02T10:00:00Z"],
    ["a", "2026-12-01T10:00:00Z"],
  ]);
  const b = computeBadges({ ...base, completedAt });
  assert.equal(find(b, "first-lesson")?.earnedAt, "2026-12-01T10:00:00Z");
  assert.equal(find(b, "section:s1")?.earnedAt, "2026-12-02T10:00:00Z");
  assert.equal(find(b, "section:s1")?.title, "Finished Week 1");
  assert.equal(find(b, "section:s2")?.earned, false);
  assert.equal(find(b, "course-complete")?.done, 2);
  completedAt.set("c", "2026-12-05T10:00:00Z");
  assert.equal(find(computeBadges({ ...base, completedAt }), "course-complete")?.earnedAt, "2026-12-05T10:00:00Z");
});

test("quiz ace needs a pass on every quiz, using each quiz's pass mark or 50%", () => {
  const quizzes = [
    { id: "q1", passMark: 70 },
    { id: "q2", passMark: null },
  ];
  const attempts = [
    { assessmentId: "q1", score: 6, maxScore: 10, submittedAt: "2026-12-01T00:00:00Z" },
    { assessmentId: "q2", score: 5, maxScore: 10, submittedAt: "2026-12-02T00:00:00Z" },
  ];
  let ace = find(computeBadges({ ...base, quizzes, attempts }), "quiz-ace");
  assert.deepEqual([ace?.earned, ace?.done, ace?.total], [false, 1, 2]);
  attempts.push({ assessmentId: "q1", score: 8, maxScore: 10, submittedAt: "2026-12-03T00:00:00Z" });
  ace = find(computeBadges({ ...base, quizzes, attempts }), "quiz-ace");
  assert.deepEqual([ace?.earned, ace?.earnedAt], [true, "2026-12-03T00:00:00Z"]);
});

test("always on time needs two dated assignments, all handed in before the deadline", () => {
  const assignments = [
    { id: "x", dueAt: "2026-12-10T00:00:00Z" },
    { id: "y", dueAt: "2026-12-12T00:00:00Z" },
    { id: "z", dueAt: null },
  ];
  assert.equal(find(computeBadges({ ...base, assignments: assignments.slice(0, 1) }), "on-time"), undefined, "one assignment isn't enough");
  const submissions = [
    { assignmentId: "x", isLate: false, submittedAt: "2026-12-09T00:00:00Z" },
    { assignmentId: "y", isLate: true, submittedAt: "2026-12-13T00:00:00Z" },
  ];
  assert.equal(find(computeBadges({ ...base, assignments, submissions }), "on-time")?.earned, false);
  submissions[1] = { assignmentId: "y", isLate: false, submittedAt: "2026-12-11T00:00:00Z" };
  const onTime = find(computeBadges({ ...base, assignments, submissions }), "on-time");
  assert.deepEqual([onTime?.earned, onTime?.earnedAt, onTime?.total], [true, "2026-12-11T00:00:00Z", 2]);
});

test("stored badges stay earned, keep their date, and come first", () => {
  const computed = computeBadges(base);
  const merged = mergeStored(computed, [
    { key: "first-lesson", title: "First steps", earnedAt: "2026-11-01T00:00:00Z" },
    { key: "section:gone", title: "Finished Old week", earnedAt: "2026-11-02T00:00:00Z" },
  ]);
  assert.deepEqual(merged.slice(0, 2).map((b) => [b.key, b.earned, b.earnedAt]), [
    ["first-lesson", true, "2026-11-01T00:00:00Z"],
    ["section:gone", true, "2026-11-02T00:00:00Z"],
  ]);
  assert.equal(merged.find((b) => b.key === "section:gone")?.icon, "layers");
  assert.equal(merged.filter((b) => !b.earned).length, 3);
});
