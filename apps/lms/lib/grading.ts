// Auto-marking for the question types that need no human grader.
// Pure functions with no I/O, so they're easy to test (grading.test.ts) and
// only ever run on the server: answer keys never reach the browser.

export const AUTO_GRADED_TYPES = [
  "single_choice",
  "multiple_choice",
  "true_false",
  "short_answer",
  "numeric",
] as const;
export type AutoGradedType = (typeof AUTO_GRADED_TYPES)[number];

export type Option = { id: string; text: string };

/** What students see (lms.questions.content). */
export type QuestionContent =
  | { options: Option[] } // single_choice, multiple_choice
  | Record<string, never>; // true_false, short_answer, numeric

/** The answer key (lms.question_keys.answer). Never sent to the browser. */
export type AnswerKey =
  | { correct: string } // single_choice: option id
  | { correct: string[] } // multiple_choice: option ids
  | { correct: boolean } // true_false
  | { accepted: string[]; caseSensitive?: boolean } // short_answer
  | { value: number; tolerance?: number }; // numeric

/** A student's answer (lms.attempt_answers.response). */
export type Response =
  | { choice?: string }
  | { choices?: string[] }
  | { value?: boolean | number }
  | { text?: string }
  | { code?: string; language?: string }; // coding: marked by running tests, not here

export function isAutoGraded(type: string): type is AutoGradedType {
  return (AUTO_GRADED_TYPES as readonly string[]).includes(type);
}

const normalise = (text: string, caseSensitive: boolean) => {
  const collapsed = text.trim().replace(/\s+/g, " ");
  return caseSensitive ? collapsed : collapsed.toLowerCase();
};

/**
 * Returns the share of the question's points earned, from 0 to 1.
 * Unanswered or malformed responses score 0.
 */
export function gradeFraction(type: AutoGradedType, key: AnswerKey, response: Response | null | undefined): number {
  if (!response) return 0;

  switch (type) {
    case "single_choice": {
      const correct = (key as { correct: string }).correct;
      return (response as { choice?: string }).choice === correct ? 1 : 0;
    }

    case "multiple_choice": {
      // Partial credit: each correct option picked earns a share, each wrong
      // option picked cancels one share, never below zero. Guessing every
      // option therefore doesn't pay.
      const correct = new Set((key as { correct: string[] }).correct);
      const picked = new Set((response as { choices?: string[] }).choices ?? []);
      if (correct.size === 0) return 0;
      let right = 0;
      let wrong = 0;
      for (const id of picked) (correct.has(id) ? right++ : wrong++);
      return Math.max(0, (right - wrong) / correct.size);
    }

    case "true_false": {
      const value = (response as { value?: unknown }).value;
      return typeof value === "boolean" && value === (key as { correct: boolean }).correct ? 1 : 0;
    }

    case "short_answer": {
      const { accepted, caseSensitive = false } = key as { accepted: string[]; caseSensitive?: boolean };
      const text = (response as { text?: unknown }).text;
      if (typeof text !== "string" || !text.trim()) return 0;
      const answer = normalise(text, caseSensitive);
      return accepted.some((a) => normalise(a, caseSensitive) === answer) ? 1 : 0;
    }

    case "numeric": {
      const { value, tolerance = 0 } = key as { value: number; tolerance?: number };
      const raw = (response as { value?: unknown }).value;
      const given = typeof raw === "number" ? raw : Number.NaN;
      if (!Number.isFinite(given)) return 0;
      // Small epsilon so 0.1 + 0.2 style floating-point noise doesn't fail.
      return Math.abs(given - value) <= Math.abs(tolerance) + 1e-9 ? 1 : 0;
    }
  }
}

/** Points for one question, rounded to two decimals like the database column. */
export function gradePoints(
  type: AutoGradedType,
  key: AnswerKey,
  response: Response | null | undefined,
  points: number
): number {
  return Math.round(gradeFraction(type, key, response) * points * 100) / 100;
}

/** Fisher–Yates shuffle with an injectable random source (for tests). */
export function shuffle<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
