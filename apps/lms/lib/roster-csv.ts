// Pure helpers for the course roster (tested in roster-csv.test.ts).

import { toCsv } from "./csv.ts";

export type RosterRow = {
  studentId: string;
  name: string;
  matric: string | null;
  email: string;
  enrolledAt: string;
  lessonsCompleted: number;
  lessonCount: number;
  progressPercent: number;
  quizzesTaken: number;
  quizCount: number;
  quizAveragePercent: number | null;
  lastActivity: string | null;
  certificateIssued: boolean;
};

/** The roster as CSV for Excel (see lib/csv.ts). */
export function rosterCsv(rows: RosterRow[]): string {
  const header = [
    "Name", "Matric number", "Email", "Enrolled", "Lessons completed", "Lessons", "Progress %",
    "Quizzes taken", "Quizzes", "Quiz average %", "Last activity", "Certificate",
  ];
  return toCsv(
    header,
    rows.map((r) => [
      r.name, r.matric, r.email, r.enrolledAt.slice(0, 10), r.lessonsCompleted, r.lessonCount, r.progressPercent,
      r.quizzesTaken, r.quizCount, r.quizAveragePercent, r.lastActivity ? r.lastActivity.slice(0, 16).replace("T", " ") : "",
      r.certificateIssued ? "Issued" : "",
    ])
  );
}
