// Lesson prerequisites (tested in lesson-locks.test.ts). The database hides
// a locked lesson's content from the student; lms.locked_lessons returns
// its title and what unlocks it, so the outline can show it with a padlock.

export type LockInfo = {
  reason: "previous" | "quiz";
  previousTitle: string | null;
  quizId: string | null;
  quizTitle: string | null;
};

export type LockedRow = {
  id: string;
  course_id: string;
  section_id: string;
  kind: string;
  title: string;
  position: number;
  duration_seconds: number | null;
  created_at: string;
  reason: string;
  previous_title: string | null;
  quiz_id: string | null;
  quiz_title: string | null;
};

export function lockInfo(row: LockedRow): LockInfo {
  return {
    reason: row.reason === "quiz" ? "quiz" : "previous",
    previousTitle: row.previous_title,
    quizId: row.quiz_id,
    quizTitle: row.quiz_title,
  };
}

/** What the student must do, e.g. 'Finish "Arrays" to unlock this lesson.' */
export function lockMessage(lock: LockInfo): string {
  if (lock.reason === "quiz") {
    return lock.quizTitle ? `Pass the quiz "${lock.quizTitle}" to unlock this lesson.` : "Pass the required quiz to unlock this lesson.";
  }
  return lock.previousTitle ? `Finish "${lock.previousTitle}" to unlock this lesson.` : "Finish the previous lesson to unlock this one.";
}

/** A short label for the lecturer's lesson list, or null when there are no rules. */
export function ruleSummary(lesson: { unlock_after_previous: boolean; unlock_quiz_id: string | null }, quizTitle?: string | null): string | null {
  const parts: string[] = [];
  if (lesson.unlock_after_previous) parts.push("after the previous lesson");
  if (lesson.unlock_quiz_id) parts.push(quizTitle ? `after passing "${quizTitle}"` : "after passing a quiz");
  return parts.length ? `Unlocks ${parts.join(" and ")}` : null;
}

/** Visible and locked lessons together, in course order within each section. */
export function mergeLessons<T extends { position: number; created_at: string }>(visible: T[], locked: T[]): T[] {
  return [...visible, ...locked].sort((a, b) => a.position - b.position || Date.parse(a.created_at) - Date.parse(b.created_at));
}
