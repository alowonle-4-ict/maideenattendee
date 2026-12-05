// Turns the lecturer's question form into what the database stores:
// `content` (shown to students) and `key` (the answer key, kept server-side).
// Choice questions are typed one option per line, with "*" before each
// correct option, e.g.
//   *Abuja
//   Lagos
//   Kano

import type { AnswerKey, AutoGradedType, Option } from "./grading.ts";

export type QuestionFields = {
  options?: string; // choice types: one per line, "*" marks correct
  correct?: string; // true_false: "true" | "false"
  accepted?: string; // short_answer: one accepted answer per line
  caseSensitive?: boolean; // short_answer
  value?: string; // numeric
  tolerance?: string; // numeric
};

export type Parsed =
  | { ok: true; content: { options?: Option[] }; key: AnswerKey }
  | { ok: false; message: string };

const lines = (text = "") =>
  text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

const OPTION_IDS = "abcdefghijklmnopqrstuvwxyz";

export function parseQuestionFields(type: AutoGradedType, fields: QuestionFields): Parsed {
  switch (type) {
    case "single_choice":
    case "multiple_choice": {
      const raw = lines(fields.options);
      if (raw.length < 2) return { ok: false, message: "Add at least two options, one per line." };
      if (raw.length > OPTION_IDS.length) return { ok: false, message: "Use at most 26 options." };

      const options: Option[] = [];
      const correct: string[] = [];
      raw.forEach((line, i) => {
        const isCorrect = line.startsWith("*");
        const text = (isCorrect ? line.slice(1) : line).trim();
        const id = OPTION_IDS[i];
        options.push({ id, text });
        if (isCorrect) correct.push(id);
      });
      if (options.some((o) => !o.text)) return { ok: false, message: "An option is empty." };
      if (new Set(options.map((o) => o.text.toLowerCase())).size !== options.length) {
        return { ok: false, message: "Two options have the same text." };
      }
      if (correct.length === 0) return { ok: false, message: 'Mark the correct option with "*" at the start of its line.' };
      if (type === "single_choice" && correct.length > 1) {
        return { ok: false, message: "Single choice needs exactly one correct option. Use multiple choice for more." };
      }
      return {
        ok: true,
        content: { options },
        key: type === "single_choice" ? { correct: correct[0] } : { correct },
      };
    }

    case "true_false":
      if (fields.correct !== "true" && fields.correct !== "false") {
        return { ok: false, message: "Choose whether the statement is true or false." };
      }
      return { ok: true, content: {}, key: { correct: fields.correct === "true" } };

    case "short_answer": {
      const accepted = lines(fields.accepted);
      if (accepted.length === 0) return { ok: false, message: "Add at least one accepted answer." };
      return { ok: true, content: {}, key: { accepted, caseSensitive: Boolean(fields.caseSensitive) } };
    }

    case "numeric": {
      const value = Number(fields.value);
      const tolerance = fields.tolerance?.trim() ? Number(fields.tolerance) : 0;
      if (!fields.value?.trim() || !Number.isFinite(value)) return { ok: false, message: "Enter the correct number." };
      if (!Number.isFinite(tolerance) || tolerance < 0) return { ok: false, message: "Tolerance must be zero or more." };
      return { ok: true, content: {}, key: { value, tolerance } };
    }
  }
}

/** The answer key as a short line for the lecturer's question list. */
export function describeKey(type: string, content: { options?: Option[] }, key: AnswerKey | null): string {
  if (!key) return "No answer key";
  const optionText = (id: string) => content.options?.find((o) => o.id === id)?.text ?? id;
  switch (type) {
    case "single_choice":
      return `Answer: ${optionText((key as { correct: string }).correct)}`;
    case "multiple_choice":
      return `Answers: ${(key as { correct: string[] }).correct.map(optionText).join(", ")}`;
    case "true_false":
      return `Answer: ${(key as { correct: boolean }).correct ? "True" : "False"}`;
    case "short_answer": {
      const k = key as { accepted: string[]; caseSensitive?: boolean };
      return `Accepts: ${k.accepted.join(" / ")}${k.caseSensitive ? " (case-sensitive)" : ""}`;
    }
    case "numeric": {
      const k = key as { value: number; tolerance?: number };
      return `Answer: ${k.value}${k.tolerance ? ` ± ${k.tolerance}` : ""}`;
    }
    case "essay": {
      const guide = (key as { guide?: string }).guide;
      return guide ? `Marked by hand · guide: ${guide.length > 80 ? guide.slice(0, 80) + "…" : guide}` : "Marked by hand";
    }
    default:
      return "";
  }
}
