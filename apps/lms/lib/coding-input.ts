// Validates the lecturer's coding-question form (tested in coding-input.test.ts).

import { isCodeLanguage, type CodeLanguage } from "./code-languages.ts";
import type { CompareMode } from "./output-compare.ts";

export type TestCaseInput = { input: string; expected: string; hidden: boolean };

export type CodingFields = {
  languages: string[];
  starter: string;
  compareMode: string;
  tolerance: string;
  timeLimitMs: string;
  cases: TestCaseInput[];
};

export type ParsedCoding =
  | {
      ok: true;
      languages: CodeLanguage[];
      starterCode: Record<string, string>;
      compareMode: CompareMode;
      floatTolerance: number | null;
      timeLimitMs: number;
      cases: TestCaseInput[];
    }
  | { ok: false; message: string };

const MAX_CASE_CHARS = 20_000;

export function parseCodingFields(fields: CodingFields): ParsedCoding {
  const languages = [...new Set(fields.languages)].filter(isCodeLanguage);
  if (languages.length === 0) return { ok: false, message: "Choose at least one language." };

  const compareMode = (["exact", "trim", "float"] as const).find((m) => m === fields.compareMode);
  if (!compareMode) return { ok: false, message: "Choose how output is compared." };

  let floatTolerance: number | null = null;
  if (compareMode === "float") {
    floatTolerance = fields.tolerance.trim() ? Number(fields.tolerance) : 1e-6;
    if (!Number.isFinite(floatTolerance) || floatTolerance < 0) {
      return { ok: false, message: "Number tolerance must be zero or more." };
    }
  }

  const timeLimitMs = fields.timeLimitMs.trim() ? Math.round(Number(fields.timeLimitMs)) : 2000;
  if (!Number.isFinite(timeLimitMs) || timeLimitMs < 100 || timeLimitMs > 15000) {
    return { ok: false, message: "Time limit must be between 100 and 15000 ms." };
  }

  // Rows left completely empty in the form are ignored.
  const cases = fields.cases.filter((c) => c.input.trim() || c.expected.trim());
  if (cases.length === 0) return { ok: false, message: "Add at least one test case." };
  if (cases.length > 30) return { ok: false, message: "Use at most 30 test cases." };
  if (cases.some((c) => !c.expected.trim())) return { ok: false, message: "Every test case needs an expected output." };
  if (cases.some((c) => c.input.length > MAX_CASE_CHARS || c.expected.length > MAX_CASE_CHARS)) {
    return { ok: false, message: "A test case is too long (20,000 characters max)." };
  }
  if (!cases.some((c) => !c.hidden)) {
    return { ok: false, message: "Leave at least one test case visible as a sample, so students can check their code." };
  }

  // The same starter goes to every chosen language unless left blank, in which
  // case students start from the language's default template.
  const starterCode: Record<string, string> = {};
  if (fields.starter.trim()) starterCode[languages[0]] = fields.starter;

  return { ok: true, languages, starterCode, compareMode, floatTolerance, timeLimitMs, cases };
}
