// Course analytics calculations, kept pure so they're tested without a
// database. Weeks start on Monday, in Lagos time.

const DAY = 24 * 60 * 60 * 1000;
const LAGOS_OFFSET = 60 * 60 * 1000; // UTC+1 all year, no daylight saving

/** The Monday (YYYY-MM-DD, Lagos time) of the week containing `at`. */
export function weekStart(at: string | number | Date): string {
  const t = new Date(at).getTime() + LAGOS_OFFSET;
  const d = new Date(t);
  const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - dow)).toISOString().slice(0, 10);
}

export type WeekCount = { week: string; count: number };

/** Counts per week for the last `weeks` weeks, oldest first, including empty weeks. */
export function weeklyCounts(dates: (string | null | undefined)[], weeks: number, now: number): WeekCount[] {
  const last = weekStart(now);
  const lastMs = Date.parse(`${last}T00:00:00Z`);
  const out: WeekCount[] = Array.from({ length: weeks }, (_, i) => ({
    week: new Date(lastMs - (weeks - 1 - i) * 7 * DAY).toISOString().slice(0, 10),
    count: 0,
  }));
  const index = new Map(out.map((w, i) => [w.week, i]));
  for (const d of dates) {
    if (!d) continue;
    const i = index.get(weekStart(d));
    if (i !== undefined) out[i].count++;
  }
  return out;
}

export type FunnelStep = { id: string; title: string; section: string; completed: number; percent: number; drop: number };

/** Share of students who completed each lesson, in curriculum order, and the drop from the lesson before. */
export function lessonFunnel(lessons: { id: string; title: string; section: string }[], completedBy: Map<string, number>, students: number): FunnelStep[] {
  let previous: number | null = null;
  return lessons.map((l) => {
    const completed = completedBy.get(l.id) ?? 0;
    const percent = students ? Math.round((completed / students) * 100) : 0;
    const drop: number = previous === null ? 0 : Math.max(0, previous - percent);
    previous = percent;
    return { ...l, completed, percent, drop };
  });
}

/** The step with the biggest fall from the one before it (at least 10 points), if any. */
export function biggestDrop(steps: FunnelStep[]): FunnelStep | null {
  const top = steps.reduce<FunnelStep | null>((best, s) => (s.drop > (best?.drop ?? 0) ? s : best), null);
  return top && top.drop >= 10 ? top : null;
}

export type QuizInput = { id: string; title: string; passMark: number | null };
export type AttemptInput = { assessmentId: string; studentId: string; score: number | null; maxScore: number | null };
export type QuizStat = { id: string; title: string; attempted: number; attemptRate: number; averagePercent: number | null; passRate: number | null; passMark: number | null };

/** Per quiz, using each student's best submitted attempt. */
export function quizStats(quizzes: QuizInput[], attempts: AttemptInput[], students: number): QuizStat[] {
  return quizzes.map((q) => {
    const best = new Map<string, number>();
    for (const a of attempts) {
      if (a.assessmentId !== q.id || a.score === null || !a.maxScore) continue;
      const pct = (a.score / a.maxScore) * 100;
      if (!best.has(a.studentId) || pct > best.get(a.studentId)!) best.set(a.studentId, pct);
    }
    const scores = [...best.values()];
    const attempted = scores.length;
    return {
      id: q.id,
      title: q.title,
      attempted,
      attemptRate: students ? Math.round((attempted / students) * 100) : 0,
      averagePercent: attempted ? Math.round(scores.reduce((t, s) => t + s, 0) / attempted) : null,
      passMark: q.passMark,
      passRate: q.passMark === null || !attempted ? null : Math.round((scores.filter((s) => s >= q.passMark!).length / attempted) * 100),
    };
  });
}

export type AssignmentInput = { id: string; title: string; maxPoints: number; dueAt: string | null };
export type SubmissionInput = { assignmentId: string; isLate: boolean; score: number | null };
export type AssignmentStat = { id: string; title: string; dueAt: string | null; submitted: number; submitRate: number; onTimeRate: number | null; averagePercent: number | null; marked: number };

export function assignmentStats(assignments: AssignmentInput[], submissions: SubmissionInput[], students: number): AssignmentStat[] {
  return assignments.map((a) => {
    const subs = submissions.filter((s) => s.assignmentId === a.id);
    const marked = subs.filter((s) => s.score !== null);
    return {
      id: a.id,
      title: a.title,
      dueAt: a.dueAt,
      submitted: subs.length,
      submitRate: students ? Math.round((subs.length / students) * 100) : 0,
      onTimeRate: subs.length ? Math.round((subs.filter((s) => !s.isLate).length / subs.length) * 100) : null,
      averagePercent: marked.length ? Math.round(marked.reduce((t, s) => t + (s.score! / a.maxPoints) * 100, 0) / marked.length) : null,
      marked: marked.length,
    };
  });
}

/** Short week label, e.g. "7 Dec". */
export function weekLabel(week: string): string {
  return new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${week}T00:00:00Z`));
}
