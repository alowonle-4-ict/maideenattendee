import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { loadAssessmentForUser, windowState } from "@/lib/quizzes";

import { startQuiz } from "./actions";

type Params = {
  params: Promise<{ courseId: string; assessmentId: string }>;
  searchParams: Promise<{ error?: string }>;
};

export const metadata: Metadata = { title: "Quiz" };

const dateTime = new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Lagos" });

export default async function AssessmentPage({ params, searchParams }: Params) {
  const { courseId, assessmentId } = await params;
  const { error } = await searchParams;
  const loaded = await loadAssessmentForUser(assessmentId);
  if (!loaded || loaded.assessment.course_id !== courseId) notFound();
  const { assessment, attempts, canManage, questionCount } = loaded;

  const inProgress = attempts.find((a) => a.status === "in_progress");
  const finished = attempts.filter((a) => a.status !== "in_progress");
  const best = finished.reduce<number | null>((max, a) => {
    if (a.score === null || !a.max_score) return max;
    const pct = (a.score / a.max_score) * 100;
    return max === null ? pct : Math.max(max, pct);
  }, null);
  const state = windowState(assessment);
  const attemptsLeft = assessment.max_attempts - attempts.length;
  const canStart = assessment.is_published && state === "open" && attemptsLeft > 0 && questionCount > 0;

  return (
    <main className="container max-w-2xl space-y-6 py-10">
      <Link href={`/learn/${courseId}`} className="text-sm text-muted-foreground hover:underline">
        ← Back to course
      </Link>

      <header className="space-y-2">
        <h1 className="font-display text-3xl font-bold">{assessment.title}</h1>
        {!assessment.is_published ? <p className="text-sm text-warning">Draft: students can't see this quiz yet.</p> : null}
        {assessment.instructions ? <p className="whitespace-pre-wrap text-muted-foreground">{assessment.instructions}</p> : null}
      </header>

      <dl className="grid grid-cols-2 gap-4 rounded-xl border bg-card p-5 text-sm sm:grid-cols-3">
        <Fact label="Questions" value={String(questionCount)} />
        <Fact label="Time limit" value={assessment.time_limit_minutes ? `${assessment.time_limit_minutes} min` : "None"} />
        <Fact label="Attempts" value={`${attempts.length} of ${assessment.max_attempts} used`} />
        {assessment.pass_mark !== null ? <Fact label="Pass mark" value={`${assessment.pass_mark}%`} /> : null}
        {assessment.opens_at ? <Fact label="Opens" value={dateTime.format(new Date(assessment.opens_at))} /> : null}
        {assessment.closes_at ? <Fact label="Closes" value={dateTime.format(new Date(assessment.closes_at))} /> : null}
        {best !== null ? <Fact label="Best score" value={`${Math.round(best)}%`} /> : null}
      </dl>

      {error ? (
        <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </p>
      ) : null}

      {inProgress ? (
        <Link
          href={`/learn/${courseId}/assessments/${assessmentId}/attempts/${inProgress.id}`}
          className="inline-block rounded-lg bg-primary px-5 py-2.5 font-medium text-primary-foreground"
        >
          Resume attempt
        </Link>
      ) : canStart ? (
        <form action={startQuiz}>
          <input type="hidden" name="courseId" value={courseId} />
          <input type="hidden" name="assessmentId" value={assessmentId} />
          <button type="submit" className="rounded-lg bg-primary px-5 py-2.5 font-medium text-primary-foreground">
            {attempts.length === 0 ? "Start quiz" : "Start another attempt"}
          </button>
          {assessment.time_limit_minutes ? (
            <p className="mt-2 text-xs text-muted-foreground">
              The timer starts as soon as you press start and keeps running if you leave the page.
            </p>
          ) : null}
        </form>
      ) : (
        <p className="text-sm text-muted-foreground">
          {state === "not_open"
            ? "This quiz hasn't opened yet."
            : state === "closed"
              ? "This quiz has closed."
              : attemptsLeft <= 0
                ? "You've used all your attempts."
                : questionCount === 0
                  ? "This quiz has no questions yet."
                  : "This quiz isn't available."}
        </p>
      )}

      {finished.length > 0 ? (
        <section className="space-y-2">
          <h2 className="font-semibold">Your attempts</h2>
          <ul className="divide-y rounded-xl border bg-card">
            {finished.map((a) => (
              <li key={a.id}>
                <Link
                  href={`/learn/${courseId}/assessments/${assessmentId}/attempts/${a.id}`}
                  className="flex items-center justify-between px-4 py-3 text-sm hover:bg-muted/60"
                >
                  <span>Attempt {a.attempt_number}</span>
                  <span className="text-muted-foreground">
                    {a.status === "submitted"
                      ? "Waiting for marking"
                      : a.score !== null && a.max_score
                        ? `${a.score} / ${a.max_score} (${Math.round((a.score / a.max_score) * 100)}%)`
                        : "—"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {canManage ? (
        <Link href={`/learn/${courseId}/manage/assessments/${assessmentId}`} className="text-sm hover:underline">
          Edit this quiz →
        </Link>
      ) : null}
    </main>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}
