// Peer review helpers: rubric parsing and score summaries. Pure, so they're
// tested without a database. Every criterion is scored 1-5.

export const MAX_CRITERIA = 10;
export const SCALE = [1, 2, 3, 4, 5] as const;
export const SCALE_LABEL: Record<number, string> = { 1: "Poor", 2: "Weak", 3: "OK", 4: "Good", 5: "Excellent" };

/** One criterion per line; blanks dropped, long lines cut, at most 10. */
export function parseCriteria(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .map((l) => l.slice(0, 200))
    .slice(0, MAX_CRITERIA);
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Average per criterion across reviews (null where nobody scored it), and overall. */
export function summarize(reviews: (number[] | null)[], criteriaCount: number): { perCriterion: (number | null)[]; overall: number | null; count: number } {
  const done = reviews.filter((s): s is number[] => Array.isArray(s) && s.length === criteriaCount);
  const perCriterion = Array.from({ length: criteriaCount }, (_, i) => (done.length ? round1(done.reduce((t, s) => t + Number(s[i]), 0) / done.length) : null));
  const all = done.flat().map(Number);
  return { perCriterion, overall: all.length ? round1(all.reduce((t, n) => t + n, 0) / all.length) : null, count: done.length };
}

/** "3.5 / 5" style label, or a dash. */
export function scoreLabel(n: number | null): string {
  return n === null ? "—" : `${n} / 5`;
}

/** Reads one score per criterion from form fields named score-0, score-1, … */
export function readScores(get: (name: string) => unknown, criteriaCount: number): number[] | null {
  const out: number[] = [];
  for (let i = 0; i < criteriaCount; i++) {
    const n = Number(get(`score-${i}`));
    if (!Number.isInteger(n) || n < 1 || n > 5) return null;
    out.push(n);
  }
  return out;
}
