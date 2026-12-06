// Quiz questions as CSV and as a printable paper (tested in quiz-export.test.ts).

import { toCsv } from "./csv.ts";
import type { AnswerKey, Option } from "./grading.ts";

export type ExportQuestion = {
  type: string;
  prompt: string;
  points: number;
  options: Option[];
  key: AnswerKey | { guide?: string } | null;
};

export const TYPE_NAMES: Record<string, string> = {
  single_choice: "Multiple choice (one answer)",
  multiple_choice: "Multiple choice (several answers)",
  true_false: "True / false",
  short_answer: "Short answer",
  numeric: "Numeric",
  essay: "Essay",
  coding: "Coding",
};

export const letter = (i: number) => String.fromCharCode(65 + i);

/** The correct answer in words, e.g. "B" or "A, C" or "True", for the CSV and the answer paper. */
export function answerText(q: ExportQuestion): string {
  const k = q.key as Record<string, unknown> | null;
  if (!k) return "";
  const optionLetter = (id: unknown) => {
    const i = q.options.findIndex((o) => o.id === id);
    return i >= 0 ? letter(i) : "";
  };
  switch (q.type) {
    case "single_choice":
      return optionLetter(k.correct);
    case "multiple_choice":
      return Array.isArray(k.correct) ? k.correct.map(optionLetter).filter(Boolean).join(", ") : "";
    case "true_false":
      return k.correct === true ? "True" : k.correct === false ? "False" : "";
    case "short_answer":
      return Array.isArray(k.accepted) ? k.accepted.join(" / ") : "";
    case "numeric":
      return k.value === undefined ? "" : `${k.value}${k.tolerance ? ` ± ${k.tolerance}` : ""}`;
    default:
      return "";
  }
}

const MAX_OPTIONS = 6;

export function quizCsv(questions: ExportQuestion[]): string {
  const header = [
    "No", "Type", "Question",
    ...Array.from({ length: MAX_OPTIONS }, (_, i) => `Option ${letter(i)}`),
    "Correct answer", "Marks", "Marking guide",
  ];
  return toCsv(
    header,
    questions.map((q, i) => [
      i + 1,
      TYPE_NAMES[q.type] ?? q.type,
      q.prompt,
      ...Array.from({ length: MAX_OPTIONS }, (_, j) => q.options[j]?.text ?? ""),
      answerText(q),
      q.points,
      q.type === "essay" ? ((q.key as { guide?: string } | null)?.guide ?? "") : "",
    ])
  );
}

export function quizFileName(courseCode: string, title: string, ext: string) {
  const safe = (s: string) => s.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `${[safe(courseCode), safe(title)].filter(Boolean).join("-").slice(0, 80) || "quiz"}.${ext}`;
}
