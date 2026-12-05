"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";

import type { Response } from "@/lib/grading";
import type { StudentQuestion } from "@/lib/quizzes";

import { submitQuiz } from "../../actions";
import { CodingAnswer } from "./coding-answer";

type Answers = Record<string, Response>;

function isAnswered(question: StudentQuestion, response: Response | undefined) {
  if (!response) return false;
  if ("choice" in response) return Boolean(response.choice);
  if ("choices" in response) return (response.choices?.length ?? 0) > 0;
  if ("code" in response) return Boolean(response.code?.trim());
  if ("text" in response) return Boolean(response.text?.trim());
  if ("value" in response) return response.value !== undefined && !Number.isNaN(response.value);
  return false;
}

function formatClock(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function QuizForm({
  attemptId,
  questions,
  deadline,
}: {
  attemptId: string;
  questions: StudentQuestion[];
  /** Epoch ms when the attempt must be handed in, or null for no limit. */
  deadline: number | null;
}) {
  const router = useRouter();
  const storageKey = `lms-attempt-${attemptId}`;
  const [answers, setAnswers] = useState<Answers>({});
  // Set in the effect below, in the browser only, so server and client render the same.
  const [remaining, setRemaining] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const submitted = useRef(false);

  // Keep answers in this browser so a refresh or dropped connection loses nothing.
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved) setAnswers(JSON.parse(saved) as Answers);
    } catch {
      /* ignore unreadable storage */
    }
  }, [storageKey]);

  const update = (questionId: string, response: Response) => {
    setAnswers((current) => {
      const next = { ...current, [questionId]: response };
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        /* storage full or blocked: answers still live in memory */
      }
      return next;
    });
  };

  const submit = useCallback(() => {
    if (submitted.current) return;
    submitted.current = true;
    setError(null);
    startTransition(async () => {
      const result = await submitQuiz(attemptId, answers);
      if (result.ok) {
        window.localStorage.removeItem(storageKey);
        router.refresh();
      } else {
        submitted.current = false;
        setError(result.message);
      }
    });
  }, [answers, attemptId, router, storageKey]);

  // Countdown; hands the attempt in automatically when time runs out.
  useEffect(() => {
    if (!deadline) return;
    setRemaining(deadline - Date.now());
    const id = setInterval(() => {
      const left = deadline - Date.now();
      setRemaining(left);
      if (left <= 0) {
        clearInterval(id);
        submit();
      }
    }, 1000);
    return () => clearInterval(id);
  }, [deadline, submit]);

  const unanswered = questions.filter((q) => !isAnswered(q, answers[q.id])).length;

  return (
    <form
      className="space-y-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (unanswered > 0 && !window.confirm(`${unanswered} question(s) unanswered. Submit anyway?`)) return;
        submit();
      }}
    >
      {remaining !== null ? (
        <div
          className={`sticky top-0 z-10 -mx-4 flex items-center justify-between border-b bg-background/95 px-4 py-2 text-sm backdrop-blur ${
            remaining < 60_000 ? "text-destructive" : ""
          }`}
        >
          <span>Time left</span>
          <span className="font-mono text-base font-semibold" aria-live="polite">
            {formatClock(remaining)}
          </span>
        </div>
      ) : null}

      <ol className="space-y-5">
        {questions.map((q, index) => (
          <li key={q.id} className="space-y-3 rounded-xl border bg-card p-5">
            <div className="flex items-start justify-between gap-4">
              <p className="whitespace-pre-wrap font-medium">
                <span className="text-muted-foreground">{index + 1}. </span>
                {q.prompt}
              </p>
              <span className="shrink-0 text-xs text-muted-foreground">
                {q.points} {q.points === 1 ? "mark" : "marks"}
              </span>
            </div>
            <QuestionInput attemptId={attemptId} question={q} response={answers[q.id]} onChange={(r) => update(q.id, r)} />
          </li>
        ))}
      </ol>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <div className="flex items-center justify-between gap-4">
        <span className="text-sm text-muted-foreground">
          {questions.length - unanswered} of {questions.length} answered
        </span>
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-primary px-5 py-2.5 font-medium text-primary-foreground disabled:opacity-60"
        >
          {pending ? "Submitting…" : "Submit quiz"}
        </button>
      </div>
    </form>
  );
}

function QuestionInput({
  attemptId,
  question,
  response,
  onChange,
}: {
  attemptId: string;
  question: StudentQuestion;
  response: Response | undefined;
  onChange: (response: Response) => void;
}) {
  const name = `q-${question.id}`;
  const optionClass = "flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 text-sm hover:bg-muted/60";

  switch (question.type) {
    case "single_choice":
      return (
        <div className="space-y-2">
          {question.options.map((o) => (
            <label key={o.id} className={optionClass}>
              <input
                type="radio"
                name={name}
                checked={(response as { choice?: string } | undefined)?.choice === o.id}
                onChange={() => onChange({ choice: o.id })}
              />
              {o.text}
            </label>
          ))}
        </div>
      );

    case "multiple_choice": {
      const picked = new Set((response as { choices?: string[] } | undefined)?.choices ?? []);
      return (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">Select all that apply. Wrong picks cancel right ones.</p>
          {question.options.map((o) => (
            <label key={o.id} className={optionClass}>
              <input
                type="checkbox"
                checked={picked.has(o.id)}
                onChange={(e) => {
                  const next = new Set(picked);
                  if (e.target.checked) next.add(o.id);
                  else next.delete(o.id);
                  onChange({ choices: [...next] });
                }}
              />
              {o.text}
            </label>
          ))}
        </div>
      );
    }

    case "true_false": {
      const value = (response as { value?: boolean } | undefined)?.value;
      return (
        <div className="flex gap-3">
          {[true, false].map((v) => (
            <label key={String(v)} className={`${optionClass} flex-1 justify-center`}>
              <input type="radio" name={name} checked={value === v} onChange={() => onChange({ value: v })} />
              {v ? "True" : "False"}
            </label>
          ))}
        </div>
      );
    }

    case "numeric":
      return (
        <input
          type="number"
          inputMode="decimal"
          step="any"
          value={(response as { value?: number } | undefined)?.value ?? ""}
          onChange={(e) =>
            onChange(e.target.value === "" ? {} : { value: Number(e.target.value) })
          }
          className="w-full max-w-xs rounded-lg border border-input bg-background px-3 py-2"
        />
      );

    case "short_answer":
      return (
        <input
          type="text"
          maxLength={2000}
          value={(response as { text?: string } | undefined)?.text ?? ""}
          onChange={(e) => onChange({ text: e.target.value })}
          className="w-full rounded-lg border border-input bg-background px-3 py-2"
        />
      );

    case "essay":
      return (
        <textarea
          rows={8}
          maxLength={10000}
          value={(response as { text?: string } | undefined)?.text ?? ""}
          onChange={(e) => onChange({ text: e.target.value })}
          placeholder="Write your answer"
          className="w-full rounded-lg border border-input bg-background px-3 py-2 leading-relaxed"
        />
      );

    case "coding":
      return (
        <CodingAnswer
          attemptId={attemptId}
          question={question}
          response={response as { code?: string; language?: string } | undefined}
          onChange={onChange}
        />
      );

    default:
      return <p className="text-sm text-muted-foreground">This question type can't be answered here yet.</p>;
  }
}
