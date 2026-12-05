"use client";

import { CheckCircle2, Play, XCircle } from "lucide-react";
import { useState, useTransition } from "react";

import { CodeEditor } from "@/components/code-editor";
import { CODE_LANGUAGES, type CodeLanguage } from "@/lib/code-languages";
import type { StudentQuestion } from "@/lib/quizzes";

import { runSamples } from "../../actions";

type Result = {
  testCaseId: string;
  passed: boolean;
  status: string;
  input?: string;
  expected?: string;
  actual?: string;
  error?: string;
};

const STATUS_TEXT: Record<string, string> = {
  wrong_answer: "Wrong output",
  compile_error: "Didn't compile",
  runtime_error: "Crashed while running",
  time_limit: "Took too long",
  error: "Couldn't run",
};

/** A coding answer: language, editor, and a button to try the sample tests. */
export function CodingAnswer({
  attemptId,
  question,
  response,
  onChange,
}: {
  attemptId: string;
  question: StudentQuestion;
  response: { code?: string; language?: string } | undefined;
  onChange: (response: { code: string; language: string }) => void;
}) {
  const coding = question.coding;
  const [results, setResults] = useState<Result[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (!coding || coding.languages.length === 0) {
    return <p className="text-sm text-muted-foreground">This coding question isn&apos;t set up yet.</p>;
  }

  const language = (coding.languages.includes(response?.language as CodeLanguage)
    ? response?.language
    : coding.languages[0]) as CodeLanguage;
  const code = response?.code ?? coding.starter[language] ?? CODE_LANGUAGES[language].starter;

  const switchLanguage = (next: CodeLanguage) => {
    const untouched = !response?.code || response.code === (coding.starter[language] ?? CODE_LANGUAGES[language].starter);
    // Swap in the new language's template unless the student has written code.
    if (untouched || window.confirm("Switch language? Your current code will be replaced by the new language's template.")) {
      onChange({ language: next, code: coding.starter[next] ?? CODE_LANGUAGES[next].starter });
      setResults(null);
    }
  };

  const run = () => {
    setMessage(null);
    startTransition(async () => {
      const outcome = await runSamples(attemptId, question.id, language, code);
      if (outcome.ok) {
        setResults(outcome.results as Result[]);
      } else {
        setResults(null);
        setMessage(outcome.message);
      }
    });
  };

  return (
    <div className="space-y-3">
      {coding.samples.length > 0 ? (
        <div className="grid gap-2 sm:grid-cols-2">
          {coding.samples.slice(0, 2).map((s, i) => (
            <div key={i} className="space-y-1 text-xs">
              <p className="font-medium text-muted-foreground">Sample {i + 1}</p>
              <pre className="overflow-x-auto rounded bg-muted p-2">
                <span className="text-muted-foreground">Input:</span>
                {"\n"}
                {s.input || "(none)"}
                {"\n"}
                <span className="text-muted-foreground">Output:</span>
                {"\n"}
                {s.expected}
              </pre>
            </div>
          ))}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <select
          value={language}
          onChange={(e) => switchLanguage(e.target.value as CodeLanguage)}
          aria-label="Language"
          className="rounded-md border border-input bg-background px-2 py-1.5 text-sm"
        >
          {coding.languages.map((l) => (
            <option key={l} value={l}>
              {CODE_LANGUAGES[l].label}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={run}
          disabled={pending}
          className="inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-medium hover:bg-muted disabled:opacity-60"
        >
          <Play className="h-4 w-4" aria-hidden />
          {pending ? "Running…" : "Run sample tests"}
        </button>
      </div>

      <CodeEditor language={language} value={code} onChange={(next) => onChange({ language, code: next })} />

      {message ? <p className="text-sm text-muted-foreground">{message}</p> : null}

      {results ? (
        <div className="space-y-2" aria-live="polite">
          <p className="text-sm font-medium">
            {results.filter((r) => r.passed).length} of {results.length} sample tests passed
            <span className="font-normal text-muted-foreground"> · hidden tests are checked when you submit</span>
          </p>
          {results.map((r, i) => (
            <details key={r.testCaseId} className="rounded-lg border text-sm" open={!r.passed}>
              <summary className="flex cursor-pointer items-center gap-2 px-3 py-2">
                {r.passed ? (
                  <CheckCircle2 className="h-4 w-4 text-success" aria-hidden />
                ) : (
                  <XCircle className="h-4 w-4 text-destructive" aria-hidden />
                )}
                Sample {i + 1}: {r.passed ? "Passed" : STATUS_TEXT[r.status] ?? "Failed"}
              </summary>
              <div className="grid gap-2 border-t p-3 text-xs sm:grid-cols-2">
                <Output label="Expected" text={r.expected ?? ""} />
                <Output label="Your output" text={r.actual ?? ""} />
                {r.error ? (
                  <div className="sm:col-span-2">
                    <Output label="Error" text={r.error} />
                  </div>
                ) : null}
              </div>
            </details>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function Output({ label, text }: { label: string; text: string }) {
  return (
    <div className="space-y-1">
      <p className="font-medium text-muted-foreground">{label}</p>
      <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded bg-muted p-2">{text || "(nothing)"}</pre>
    </div>
  );
}
