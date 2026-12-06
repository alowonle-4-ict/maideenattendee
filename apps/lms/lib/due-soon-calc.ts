// Which work a student still has to do soon (tested in due-soon-calc.test.ts):
//
// - Assignments not yet submitted and quizzes not yet finished, with a
//   deadline in the next 7 days, soonest first.
// - Overdue: an assignment past its due date that still accepts late work,
//   for up to 14 days after the deadline. These come first.
// - Left out: work with no deadline, quizzes that have closed or haven't
//   opened yet, and assignments past a deadline that doesn't take late work
//   (nothing the student can do about those).
// - A quiz with an unfinished attempt is still listed, as "in progress".

export const DUE_WINDOW_DAYS = 7;
export const OVERDUE_WINDOW_DAYS = 14;
const DAY = 24 * 60 * 60 * 1000;

export type DueCandidate = {
  id: string;
  kind: "quiz" | "assignment";
  courseId: string;
  courseCode: string;
  title: string;
  deadline: string | null;
  /** Assignments: whether late submissions are accepted. */
  allowLate?: boolean;
  /** Quizzes: when it opens, if it has an opening time. */
  opensAt?: string | null;
};

/** What the student has done on an item. */
export type DueProgress = "done" | "in_progress";

export type DueItem = DueCandidate & {
  state: "overdue" | "due_soon";
  inProgress: boolean;
  /** Whole days until (positive) or since (negative) the deadline, rounded towards today. */
  days: number;
};

export function dueSoon(candidates: DueCandidate[], progress: Map<string, DueProgress>, now: number): DueItem[] {
  const items: DueItem[] = [];
  for (const c of candidates) {
    if (!c.deadline || progress.get(c.id) === "done") continue;
    const deadline = Date.parse(c.deadline);
    if (Number.isNaN(deadline)) continue;
    const diff = deadline - now;
    const inProgress = progress.get(c.id) === "in_progress";

    if (diff >= 0) {
      if (diff > DUE_WINDOW_DAYS * DAY) continue;
      if (c.kind === "quiz" && c.opensAt && Date.parse(c.opensAt) > now) continue;
      items.push({ ...c, state: "due_soon", inProgress, days: Math.floor(diff / DAY) });
    } else {
      if (c.kind !== "assignment" || !c.allowLate || -diff > OVERDUE_WINDOW_DAYS * DAY) continue;
      items.push({ ...c, state: "overdue", inProgress, days: -Math.floor(-diff / DAY) });
    }
  }
  return items.sort((a, b) => {
    if (a.state !== b.state) return a.state === "overdue" ? -1 : 1;
    return Date.parse(a.deadline!) - Date.parse(b.deadline!);
  });
}

/** "Due within a day", "Due in 3 days", "Overdue", "2 days overdue". */
export function dueLabel(item: Pick<DueItem, "state" | "days">): string {
  if (item.state === "overdue") {
    const d = Math.abs(item.days);
    if (d === 0) return "Overdue";
    return `${d} day${d === 1 ? "" : "s"} overdue`;
  }
  // Counted in 24-hour periods, not calendar days; the page shows the exact time too.
  if (item.days === 0) return "Due within a day";
  return `Due in ${item.days} day${item.days === 1 ? "" : "s"}`;
}
