// How a program's output is compared with a test case's expected output
// (lms.coding_problems.compare_mode). Pure, so it's unit-tested.

export type CompareMode = "exact" | "trim" | "float";

const normaliseNewlines = (s: string) => s.replace(/\r\n?/g, "\n");

/** Trailing spaces on each line and blank lines at the end are ignored. */
function trimmed(s: string) {
  return normaliseNewlines(s)
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/, ""))
    .join("\n")
    .replace(/\n+$/, "");
}

export function outputsMatch(actual: string, expected: string, mode: CompareMode, tolerance = 1e-6): boolean {
  switch (mode) {
    case "exact":
      return normaliseNewlines(actual) === normaliseNewlines(expected);
    case "trim":
      return trimmed(actual) === trimmed(expected);
    case "float": {
      // Compare token by token; numbers may differ by `tolerance`, other
      // tokens must match exactly.
      const a = trimmed(actual).split(/\s+/).filter(Boolean);
      const e = trimmed(expected).split(/\s+/).filter(Boolean);
      if (a.length !== e.length) return false;
      return a.every((token, i) => {
        const x = Number(token);
        const y = Number(e[i]);
        if (Number.isFinite(x) && Number.isFinite(y) && e[i] !== "") return Math.abs(x - y) <= tolerance + 1e-12;
        return token === e[i];
      });
    }
  }
}

export type TestOutcome = { passed: boolean; weight: number };

/** Share of the question's points earned, weighted by test case. */
export function scoreFromTests(outcomes: TestOutcome[]): number {
  const total = outcomes.reduce((sum, o) => sum + o.weight, 0);
  if (total <= 0) return 0;
  return outcomes.reduce((sum, o) => sum + (o.passed ? o.weight : 0), 0) / total;
}
