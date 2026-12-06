// The gradebook as CSV for Excel (tested in gradebook-export.test.ts).

import { toCsv } from "./csv.ts";
import type { Cell, GradeItem, StudentGrade, Weights } from "./gradebook-calc.ts";

export function cellText(cell: Cell | undefined): string {
  if (!cell) return "";
  switch (cell.state) {
    case "marked":
      return String(Math.round((cell.percent ?? 0) * 10) / 10);
    case "missing":
      return "0 (missing)";
    case "pending":
      return "To mark";
    default:
      return "";
  }
}

export function gradebookCsv(
  items: GradeItem[],
  weights: Weights,
  students: { name: string; matric: string | null; grade: StudentGrade }[]
): string {
  const header = [
    "Name",
    "Matric number",
    ...items.map((i) => `${i.kind === "quiz" ? "Quiz" : "Assignment"}: ${i.title} (%)`),
    `Quizzes (%) [${weights.quiz}%]`,
    `Assignments (%) [${weights.assignment}%]`,
    "Total (%)",
    "Grade",
  ];
  return toCsv(
    header,
    students.map((s) => [
      s.name,
      s.matric,
      ...items.map((i) => cellText(s.grade.cells[i.id])),
      s.grade.quizPercent,
      s.grade.assignmentPercent,
      s.grade.total,
      s.grade.letter,
    ])
  );
}
