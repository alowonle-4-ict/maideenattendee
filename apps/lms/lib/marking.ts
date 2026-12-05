// Pure helpers for manual marking (tested in marking.test.ts).

export type MarkInput = { questionId: string; points: number; score: string; feedback: string };

export type ParsedMark = { questionId: string; score: number | null; feedback: string | null };

/**
 * Validates the marks a lecturer typed: blank means "not marked yet";
 * otherwise a number from 0 to the question's points, in quarter marks.
 */
export function parseMarks(inputs: MarkInput[]): { ok: true; marks: ParsedMark[] } | { ok: false; message: string } {
  const marks: ParsedMark[] = [];
  for (const [i, input] of inputs.entries()) {
    const raw = input.score.trim();
    let score: number | null = null;
    if (raw !== "") {
      score = Number(raw);
      if (!Number.isFinite(score)) return { ok: false, message: `Question ${i + 1}: enter a number.` };
      if (score < 0 || score > input.points) {
        return { ok: false, message: `Question ${i + 1}: marks must be between 0 and ${input.points}.` };
      }
      score = Math.round(score * 4) / 4;
    }
    const feedback = input.feedback.trim().slice(0, 5000) || null;
    marks.push({ questionId: input.questionId, score, feedback });
  }
  return { ok: true, marks };
}

/** Total score and whether every question now has a mark. */
export function attemptTotals(scores: (number | null)[]) {
  const total = scores.reduce<number>((sum, s) => sum + (s ?? 0), 0);
  return {
    score: Math.round(total * 100) / 100,
    complete: scores.every((s) => s !== null),
  };
}
