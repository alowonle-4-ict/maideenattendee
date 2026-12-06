import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PrintButton } from "@/components/print-button";
import { answerText, letter } from "@/lib/quiz-export";
import { loadQuizForExport } from "@/lib/quiz-export-load";

export const metadata: Metadata = { title: "Print quiz" };

type Params = {
  params: Promise<{ courseId: string; assessmentId: string }>;
  searchParams: Promise<{ answers?: string }>;
};

/** The quiz as a printable question paper, or with answers and marking guides for the lecturer. */
export default async function PrintQuizPage({ params, searchParams }: Params) {
  const { courseId, assessmentId } = await params;
  const withAnswers = (await searchParams).answers === "1";
  const quiz = await loadQuizForExport(courseId, assessmentId);
  if (!quiz) notFound();
  const total = quiz.questions.reduce((n, q) => n + q.points, 0);
  const tab = (active: boolean) =>
    `rounded-full border px-3 py-1 font-medium ${active ? "border-foreground bg-foreground text-background" : "hover:bg-muted"}`;

  return (
    <main className="container max-w-3xl space-y-6 py-10 print:max-w-none print:py-0">
      <div className="space-y-3 print:hidden">
        <Link href={`/learn/${courseId}/manage/assessments/${assessmentId}`} className="text-sm text-muted-foreground hover:underline">
          ← Back to the quiz
        </Link>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Link href="?" className={tab(!withAnswers)}>
            Question paper
          </Link>
          <Link href="?answers=1" className={tab(withAnswers)}>
            With answers
          </Link>
          <span className="flex-1" />
          <PrintButton />
        </div>
      </div>

      <article className="space-y-6 rounded-xl border bg-white p-8 text-slate-900 print:rounded-none print:border-0 print:p-0">
        <header className="space-y-1 border-b pb-4 text-center">
          <p className="text-sm font-semibold uppercase tracking-wide">
            {quiz.course.code}: {quiz.course.title}
          </p>
          <h1 className="text-2xl font-bold">{quiz.assessment.title}</h1>
          <p className="text-sm">
            {quiz.questions.length} question{quiz.questions.length === 1 ? "" : "s"} · {total} mark{total === 1 ? "" : "s"}
            {quiz.assessment.timeLimit ? ` · ${quiz.assessment.timeLimit} minutes` : ""}
            {withAnswers ? " · ANSWERS" : ""}
          </p>
          {!withAnswers ? (
            <p className="pt-3 text-left text-sm">
              Name: ________________________________ &nbsp; Matric number: ____________________
            </p>
          ) : null}
        </header>
        {quiz.assessment.instructions ? <p className="whitespace-pre-wrap text-sm italic">{quiz.assessment.instructions}</p> : null}

        <ol className="space-y-5">
          {quiz.questions.map((q, i) => (
            <li key={i} className="break-inside-avoid space-y-2 text-sm">
              <p className="flex gap-2 font-medium">
                <span>{i + 1}.</span>
                <span className="flex-1 whitespace-pre-wrap">{q.prompt}</span>
                <span className="whitespace-nowrap text-xs font-normal">
                  [{q.points} mark{q.points === 1 ? "" : "s"}]
                </span>
              </p>
              {q.options.length ? (
                <ul className="ml-6 space-y-1">
                  {q.options.map((o, j) => (
                    <li key={o.id}>
                      {letter(j)}. {o.text}
                    </li>
                  ))}
                </ul>
              ) : q.type === "true_false" ? (
                <p className="ml-6">True / False</p>
              ) : null}
              {withAnswers ? (
                <div className="ml-6 rounded border-l-4 border-green-600 bg-green-50 px-3 py-1.5">
                  {q.type === "essay" ? (
                    <p className="whitespace-pre-wrap">
                      <span className="font-semibold">Marking guide: </span>
                      {(q.key as { guide?: string } | null)?.guide || "None given"}
                    </p>
                  ) : (
                    <p>
                      <span className="font-semibold">Answer: </span>
                      {answerText(q) || (q.type === "coding" ? "Marked by test cases" : "Not set")}
                    </p>
                  )}
                </div>
              ) : q.type === "essay" ? (
                <div className="ml-6 space-y-6 pt-2" aria-hidden>
                  {Array.from({ length: 6 }, (_, k) => (
                    <div key={k} className="border-b border-slate-300" />
                  ))}
                </div>
              ) : null}
            </li>
          ))}
        </ol>
      </article>
    </main>
  );
}
