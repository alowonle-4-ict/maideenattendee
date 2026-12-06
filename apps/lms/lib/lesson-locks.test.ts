import assert from "node:assert/strict";
import { test } from "node:test";

import { lockInfo, lockMessage, mergeLessons, ruleSummary, type LockedRow } from "./lesson-locks.ts";

const row: LockedRow = {
  id: "l2",
  course_id: "c",
  section_id: "s",
  kind: "article",
  title: "Linked lists",
  position: 2,
  duration_seconds: null,
  created_at: "2026-12-01T10:00:00Z",
  reason: "previous",
  previous_title: "Arrays",
  quiz_id: null,
  quiz_title: null,
};

test("lock messages tell the student what to do", () => {
  assert.equal(lockMessage(lockInfo(row)), 'Finish "Arrays" to unlock this lesson.');
  assert.equal(lockMessage(lockInfo({ ...row, previous_title: null })), "Finish the previous lesson to unlock this one.");
  assert.equal(lockMessage(lockInfo({ ...row, reason: "quiz", quiz_id: "q", quiz_title: "Week 1 quiz" })), 'Pass the quiz "Week 1 quiz" to unlock this lesson.');
  assert.equal(lockInfo({ ...row, reason: "anything" }).reason, "previous");
});

test("rule summaries for the lecturer", () => {
  assert.equal(ruleSummary({ unlock_after_previous: false, unlock_quiz_id: null }), null);
  assert.equal(ruleSummary({ unlock_after_previous: true, unlock_quiz_id: null }), "Unlocks after the previous lesson");
  assert.equal(ruleSummary({ unlock_after_previous: true, unlock_quiz_id: "q" }, "Quiz 1"), 'Unlocks after the previous lesson and after passing "Quiz 1"');
});

test("locked lessons slot back into course order", () => {
  const a = { id: "a", position: 1, created_at: "2026-12-01T09:00:00Z" };
  const b = { id: "b", position: 2, created_at: "2026-12-01T09:00:00Z" };
  const c = { id: "c", position: 2, created_at: "2026-12-01T10:00:00Z" };
  assert.deepEqual(mergeLessons([a, c], [b]).map((l) => l.id), ["a", "b", "c"]);
});
