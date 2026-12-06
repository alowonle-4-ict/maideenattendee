// Pure helpers for the course roster (tested in roster-csv.test.ts).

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

/** CSV for Excel: BOM so names with accents open correctly, every field quoted. */
export function rosterCsv(rows: RosterRow[]): string {
  const quote = (value: string | number | null) => {
    let text = value === null ? "" : String(value);
    // Stop spreadsheet formula injection from names like "=HYPERLINK(...)".
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  };
  const header = [
    "Name", "Matric number", "Email", "Enrolled", "Lessons completed", "Lessons", "Progress %",
    "Quizzes taken", "Quizzes", "Quiz average %", "Last activity", "Certificate",
  ];
  const lines = rows.map((r) =>
    [
      r.name, r.matric, r.email, r.enrolledAt.slice(0, 10), r.lessonsCompleted, r.lessonCount, r.progressPercent,
      r.quizzesTaken, r.quizCount, r.quizAveragePercent, r.lastActivity ? r.lastActivity.slice(0, 16).replace("T", " ") : "",
      r.certificateIssued ? "Issued" : "",
    ].map(quote).join(",")
  );
  return "﻿" + [header.map(quote).join(","), ...lines].join("\r\n") + "\r\n";
}
