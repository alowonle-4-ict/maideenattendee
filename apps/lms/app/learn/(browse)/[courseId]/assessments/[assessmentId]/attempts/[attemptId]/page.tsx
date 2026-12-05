import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { attemptDeadline, loadAttemptForUser } from "@/lib/quizzes";

import { QuizForm } from "./quiz-form";

type Params = { params: Promise<{ courseId: string; assessmentId: string; attemptId: string }> };

export const metadata: Metadata = { title: "Quiz attempt" };

// Submitting runs coding answers against every test on the Judge0 server.
export const maxDuration = 60;

export default async function AttemptPage({ params }: Params) {
  const { courseId, assessmentId, attemptId } = await params;
  const loaded = await loadAttemptForUser(attemptId);
  if (!loaded || loaded.assessment.id !== assessmentId || loaded.assessment.course_id !== courseId) notFound();
  const { attempt, assessment, questions, answers } = loaded;

  const back = (
    <Link href={`/learn/${courseId}/assessments/${assessmentId}`} className="text-sm text-muted-foreground hover:underline">
      ← {assessment.title}
    </Link>
  );

  if (attempt.status === "in_progress") {
    return (
      <main className="container max-w-2xl space-y-6 py-8">
        {back}
        <h1 className="font-display text-2xl font-bold">
          {assessment.title} · attempt {attempt.attempt_number}
        </h1>
        <QuizForm attemptId={attempt.id} questions={questions} deadline={attemptDeadline(attempt, assessment)} />
      </main>
    );
  }

  const percent = attempt.score !== null && attempt.max_score ? Math.round((attempt.score / attempt.max_score) * 100) : null;
  const passed = percent !== null && assessment.pass_mark !== null ? percent >= assessment.pass_mark : null;

  return (
    <main className="container max-w-2xl space-y-6 py-8">
      {back}
      <header className="space-y-3 rounded-xl border bg-card p-6 text-center">
        <p className="text-sm text-muted-foreground">Attempt {attempt.attempt_number}</p>
        {attempt.status === "submitted" ? (
          <>
            <p className="text-2xl font-bold">Submitted</p>
            <p className="text-sm text-muted-foreground">
              Some answers need marking by your lecturer. Your auto-marked score so far is {attempt.score} / {attempt.max_score}.
            </p>
          </>
        ) : (
          <>
            <p className="text-4xl font-bold">{percent}%</p>
            <p className="text-muted-foreground">
              {attempt.score} / {attempt.max_score} marks
            </p>
            {passed !== null ? (
              <p className={`font-medium ${passed ? "text-success" : "text-destructive"}`}>
                {passed ? "Passed" : `Not passed (pass mark ${assessment.pass_mark}%)`}
              </p>
            ) : null}
          </>
        )}
      </header>

      <ol className="space-y-3">
        {questions.map((q, index) => {
          const answer = answers.get(q.id);
          const score = answer?.score ?? null;
          const full = score !== null && score >= q.points;
          const none = score !== null && score <= 0;
          return (
            <li key={q.id} className="flex items-start justify-between gap-4 rounded-xl border bg-card p-4">
              <div className="space-y-2">
                <p className="text-sm">
                  <span className="text-muted-foreground">{index + 1}. </span>
                  {q.prompt}
                </p>
                {answer?.feedback ? (
                  <p className="whitespace-pre-wrap rounded-lg bg-primary/5 p-2 text-sm">
                    <span className="font-medium">Feedback: </span>
                    {answer.feedback}
                  </p>
                ) : null}
              </div>
              <span
                className={`shrink-0 text-sm font-medium ${
                  score === null ? "text-muted-foreground" : full ? "text-success" : none ? "text-destructive" : "text-warning"
                }`}
              >
                {score === null ? "To be marked" : `${full ? "✓" : none ? "✗" : "½"} ${score}/${q.points}`}
              </span>
            </li>
          );
        })}
      </ol>
    </main>
  );
}
