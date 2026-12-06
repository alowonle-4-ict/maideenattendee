// Which students need attention, and why (tested in progress-report-calc.test.ts).
// Shown to course staff on the Progress report page:
//
// - Hasn't started: no lesson, quiz or assignment activity, enrolled over 7 days ago.
// - Inactive: nothing done for 14 days or more.
// - Behind on lessons: under 50% of lessons done and 30 or more points
//   behind the class median.
// - Missed work: quizzes or assignments past their deadline with nothing
//   submitted (the gradebook's "missing" items).
// - Failing: a course total under 40% (grade F).
//
// "High" attention: hasn't started, failing, or two or more missed items.
// Anything else flagged is "medium". Students with no flags aren't listed.

import { toCsv } from "./csv.ts";

export const INACTIVE_DAYS = 14;
export const NOT_STARTED_GRACE_DAYS = 7;
export const BEHIND_POINTS = 30;
const DAY = 24 * 60 * 60 * 1000;

export type ProgressStudent = {
  id: string;
  name: string;
  matric: string | null;
  email: string;
  enrolledAt: string;
  lessonCount: number;
  progressPercent: number;
  lastActivity: string | null;
  missedTitles: string[];
  total: number | null;
  letter: string | null;
};

export type FlagKind = "not_started" | "inactive" | "behind" | "missed_work" | "failing";
export type Flag = { kind: FlagKind; text: string };
export type Attention = ProgressStudent & { level: "high" | "medium"; flags: Flag[] };

export function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function flagStudent(s: ProgressStudent, classMedian: number, now: number): Flag[] {
  const flags: Flag[] = [];
  if (!s.lastActivity) {
    if (now - Date.parse(s.enrolledAt) > NOT_STARTED_GRACE_DAYS * DAY) flags.push({ kind: "not_started", text: "Hasn't started the course" });
  } else {
    const idle = Math.floor((now - Date.parse(s.lastActivity)) / DAY);
    if (idle >= INACTIVE_DAYS) flags.push({ kind: "inactive", text: `No activity for ${idle} days` });
  }
  if (s.lessonCount > 0 && s.lastActivity && s.progressPercent < 50 && classMedian - s.progressPercent >= BEHIND_POINTS) {
    flags.push({ kind: "behind", text: `Behind on lessons: ${s.progressPercent}% done (class median ${Math.round(classMedian)}%)` });
  }
  if (s.missedTitles.length) {
    const shown = s.missedTitles.slice(0, 3).join(", ") + (s.missedTitles.length > 3 ? ", …" : "");
    flags.push({ kind: "missed_work", text: `Missed ${plural(s.missedTitles.length, "item")}: ${shown}` });
  }
  if (s.total !== null && s.total < 40) flags.push({ kind: "failing", text: `Failing: ${s.total}% (${s.letter ?? "F"})` });
  return flags;
}

export function needsAttention(students: ProgressStudent[], now = Date.now()): Attention[] {
  const classMedian = median(students.filter((s) => s.lessonCount > 0).map((s) => s.progressPercent));
  const rank = { high: 0, medium: 1 };
  return students
    .flatMap((s): Attention[] => {
      const flags = flagStudent(s, classMedian, now);
      if (!flags.length) return [];
      const high = flags.some((f) => f.kind === "not_started" || f.kind === "failing") || s.missedTitles.length >= 2;
      return [{ ...s, level: high ? "high" : "medium", flags }];
    })
    .sort((a, b) => rank[a.level] - rank[b.level] || b.flags.length - a.flags.length || a.name.localeCompare(b.name));
}

/** The students needing attention as CSV for Excel (see lib/csv.ts). */
export function attentionCsv(rows: Attention[]): string {
  return toCsv(
    ["Name", "Matric number", "Email", "Attention", "Reasons", "Lesson progress %", "Last activity", "Missed items", "Course total %", "Grade"],
    rows.map((r) => [
      r.name,
      r.matric,
      r.email,
      r.level === "high" ? "High" : "Medium",
      r.flags.map((f) => f.text).join("; "),
      r.progressPercent,
      r.lastActivity ? r.lastActivity.slice(0, 10) : "Never",
      r.missedTitles.join("; "),
      r.total,
      r.letter,
    ]),
  );
}
