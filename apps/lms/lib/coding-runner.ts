import "server-only";

import type { CodeLanguage } from "@/lib/code-languages";
import { runCode, type RunResult } from "@/lib/judge0";
import { outputsMatch, scoreFromTests, type CompareMode } from "@/lib/output-compare";

export type CodingProblem = {
  time_limit_ms: number;
  memory_limit_kb: number;
  compare_mode: CompareMode;
  float_tolerance: number | null;
};

export type TestCase = { id: string; input: string; expected_output: string; is_sample: boolean; weight: number };

export type CaseResult = {
  testCaseId: string;
  sample: boolean;
  passed: boolean;
  status: RunResult["status"];
  timeSeconds: number | null;
  /** Only for sample tests: hidden tests never reveal input or output. */
  input?: string;
  expected?: string;
  actual?: string;
  error?: string;
};

/**
 * Runs a program against test cases on the Judge0 server, a few at a time,
 * and compares each output. Returns per-case results and the earned share.
 */
export async function runTests(problem: CodingProblem, cases: TestCase[], language: CodeLanguage, source: string) {
  const results: CaseResult[] = [];
  const CONCURRENCY = 4;

  for (let i = 0; i < cases.length; i += CONCURRENCY) {
    const batch = cases.slice(i, i + CONCURRENCY);
    const runs = await Promise.all(
      batch.map((c) =>
        runCode({
          language,
          source,
          stdin: c.input,
          timeLimitMs: problem.time_limit_ms,
          memoryLimitKb: problem.memory_limit_kb,
        })
      )
    );
    batch.forEach((c, j) => {
      const run = runs[j];
      const passed =
        run.status === "accepted" &&
        outputsMatch(run.stdout, c.expected_output, problem.compare_mode, problem.float_tolerance ?? undefined);
      results.push({
        testCaseId: c.id,
        sample: c.is_sample,
        passed,
        status: run.status === "accepted" && !passed ? "wrong_answer" : run.status,
        timeSeconds: run.timeSeconds,
        ...(c.is_sample
          ? { input: c.input, expected: c.expected_output, actual: run.stdout, error: run.stderr || undefined }
          : {}),
      });
    });
    // A compile error fails every test the same way; don't keep calling Judge0.
    if (runs.some((r) => r.status === "compile_error")) {
      for (const c of cases.slice(i + CONCURRENCY)) {
        results.push({ testCaseId: c.id, sample: c.is_sample, passed: false, status: "compile_error", timeSeconds: null });
      }
      break;
    }
  }

  const fraction = scoreFromTests(
    results.map((r) => ({ passed: r.passed, weight: Number(cases.find((c) => c.id === r.testCaseId)?.weight ?? 1) }))
  );
  return { results, fraction };
}
