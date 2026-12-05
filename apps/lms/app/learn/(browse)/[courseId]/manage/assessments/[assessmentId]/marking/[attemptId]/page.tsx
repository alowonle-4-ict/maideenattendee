import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { CODE_LANGUAGES, isCodeLanguage } from "@/lib/code-languages";
import { loadCourse } from "@/lib/courses";
import type { AnswerKey, Option } from "@/lib/grading";
import { isAiMarkingConfigured } from "@/lib/ai-marking";
import { isJudgeConfigured } from "@/lib/judge0";

import { rerunCodingTests } from "../actions";
import { AiSuggest } from "./ai-suggest";
import { MarkForm } from "./mark-form";

export const metadata: Metadata = { title: "Mark attempt" };
// Re-running a coding answer's tests can take a while.
export const maxDuration = 60;

type Params = { params: Promise<{ courseId: string; assessmentId: string; attemptId: string }> };

type QuestionRow = {
  id: string;
  type: string;
  prompt: string;
  points: number;
  content: { options?: Option[] };
  question_keys: { answer: AnswerKey } | { answer: AnswerKey }[] | null;
};
type CaseResult = { testCaseId: string; sample: boolean; passed: boolean; status: string; actual?: string; error?: string };

const input = "w-full rounded-lg border border-input bg-background px-3 py-2 text-sm";

export default async function MarkAttemptPage({ params }: Params) {
  const { courseId, assessmentId, attemptId } = await params;
  const { supabase, course, canManage } = await loadCourse(courseId);
  if (!canManage) notFound();
  const lms = supabase.schema("lms");

  // Course managers can read the attempt, answers, questions, keys and code
  // submissions under lms RLS.
  const { data: attempt } = await lms
    .from("attempts")
    .select("id, assessment_id, student_id, attempt_number, status, score, max_score, submitted_at")
    .eq("id", attemptId)
    .eq("assessment_id", assessmentId)
    .maybeSingle();
  if (!attempt || attempt.status === "in_progress") notFound();

  const [{ data: assessment }, { data: items }, { data: answers }, { data: submissions }, { data: student }] = await Promise.all([
    lms.from("assessments").select("id, title").eq("id", assessmentId).maybeSingle(),
    lms
      .from("assessment_items")
      .select("position, points_override, question:questions(id, type, prompt, points, content, question_keys(answer))")
      .eq("assessment_id", assessmentId)
      .order("position"),
    lms.from("attempt_answers").select("id, question_id, response, score, feedback").eq("attempt_id", attemptId),
    lms
      .from("code_submissions")
      .select("attempt_answer_id, language, results, score, created_at")
      .eq("student_id", attempt.student_id)
      .eq("kind", "submit")
      .order("created_at", { ascending: false }),
    supabase.from("profiles").select("full_name, matric_number").eq("id", attempt.student_id).maybeSingle(),
  ]);

  const answerByQuestion = new Map((answers ?? []).map((a) => [a.question_id as string, a]));
  const latestRun = new Map<string, { results: CaseResult[]; language: string }>();
  for (const s of submissions ?? []) {
    const key = s.attempt_answer_id as string | null;
    if (key && !latestRun.has(key)) latestRun.set(key, { results: (s.results as CaseResult[]) ?? [], language: s.language as string });
  }
  const runnerReady = isJudgeConfigured();
  const aiReady = isAiMarkingConfigured();

  const questions = ((items ?? []) as unknown as { points_override: number | null; question: QuestionRow | null }[])
    .filter((i) => i.question)
    .map((i) => ({ ...i.question!, points: Number(i.points_override ?? i.question!.points) }));

  return (
    <main className="container max-w-3xl space-y-6 py-10">
      <div className="space-y-1">
        <Link
          href={`/learn/${course.id}/manage/assessments/${assessmentId}/marking`}
          className="text-sm text-muted-foreground hover:underline"
        >
          ← Marking: {assessment?.title as string}
        </Link>
        <h1 className="font-display text-2xl font-bold">
          {(student?.full_name as string) ?? "Student"}
          {student?.matric_number ? <span className="font-normal text-muted-foreground"> · {student.matric_number as string}</span> : null}
        </h1>
        <p className="text-sm text-muted-foreground">
          Attempt {attempt.attempt_number as number} · currently {attempt.score ?? 0} / {attempt.max_score ?? "—"} ·{" "}
          <span className={attempt.status === "submitted" ? "text-warning" : "text-success"}>
            {attempt.status === "submitted" ? "needs marking" : "marked"}
          </span>
        </p>
      </div>

      <MarkForm courseId={course.id} assessmentId={assessmentId} attemptId={attemptId}>
        {questions.map((q, index) => {
          const answer = answerByQuestion.get(q.id);
          const response = (answer?.response ?? null) as Record<string, unknown> | null;
          const key = (Array.isArray(q.question_keys) ? q.question_keys[0] : q.question_keys)?.answer ?? null;
          const run = answer ? latestRun.get(answer.id as string) : undefined;
          const unmarked = answer?.score === null || answer?.score === undefined;

          return (
            <section
              key={q.id}
              className={`space-y-3 rounded-xl border bg-card p-5 ${unmarked ? "border-warning/60" : ""}`}
            >
              <input type="hidden" name="questionId" value={q.id} />
              <input type="hidden" name={`points:${q.id}`} value={q.points} />
              <div className="flex items-start justify-between gap-3">
                <p className="whitespace-pre-wrap text-sm font-medium">
                  <span className="text-muted-foreground">{index + 1}. </span>
                  {q.prompt}
                </p>
                <span className="shrink-0 text-xs text-muted-foreground">{q.points} marks</span>
              </div>

              <StudentAnswer type={q.type} content={q.content} answerKey={key} response={response} />

              {q.type === "coding" ? (
                <div className="space-y-2">
                  {run ? (
                    <p className="text-sm">
                      <span className="font-medium">{run.results.filter((r) => r.passed).length}</span> of {run.results.length} tests
                      passed
                      <span className="text-muted-foreground">
                        {" "}
                        ({run.results.filter((r) => !r.sample && r.passed).length} of {run.results.filter((r) => !r.sample).length} hidden)
                      </span>
                    </p>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      {runnerReady ? "Not run yet." : "Not run: the code runner (Judge0) isn't connected. Mark by reading the code."}
                    </p>
                  )}
                  {run?.results.some((r) => r.error) ? (
                    <pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded bg-muted p-2 text-xs">
                      {run.results.find((r) => r.error)?.error}
                    </pre>
                  ) : null}
                  {runnerReady && response?.code ? (
                    <button
                      type="submit"
                      formAction={rerunCodingTests}
                      name="rerunQuestionId"
                      value={q.id}
                      className="rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-muted"
                    >
                      Re-run all tests and re-mark
                    </button>
                  ) : null}
                </div>
              ) : null}

              {q.type === "essay" && aiReady && typeof response?.text === "string" && response.text.trim() ? (
                <AiSuggest courseId={course.id} attemptId={attemptId} questionId={q.id} />
              ) : null}

              <div className="grid gap-3 sm:grid-cols-[8rem_1fr]">
                <label className="block space-y-1 text-sm">
                  <span className="font-medium">Marks</span>
                  <input
                    name={`score:${q.id}`}
                    type="number"
                    min={0}
                    max={q.points}
                    step={0.25}
                    defaultValue={answer?.score ?? ""}
                    placeholder={`0–${q.points}`}
                    className={input}
                  />
                </label>
                <label className="block space-y-1 text-sm">
                  <span className="font-medium">Feedback for the student (optional)</span>
                  <textarea name={`feedback:${q.id}`} rows={2} maxLength={5000} defaultValue={answer?.feedback ?? ""} className={input} />
                </label>
              </div>
            </section>
          );
        })}
      </MarkForm>
    </main>
  );
}

/** The student's answer, with the answer key where there is one. */
function StudentAnswer({
  type,
  content,
  answerKey,
  response,
}: {
  type: string;
  content: { options?: Option[] };
  answerKey: AnswerKey | null;
  response: Record<string, unknown> | null;
}) {
  const blank = <p className="text-sm italic text-muted-foreground">No answer.</p>;
  const k = answerKey as Record<string, unknown> | null;

  switch (type) {
    case "single_choice":
    case "multiple_choice": {
      const picked = new Set(
        type === "single_choice" ? [response?.choice as string] : ((response?.choices as string[]) ?? [])
      );
      const correct = new Set(type === "single_choice" ? [k?.correct as string] : ((k?.correct as string[]) ?? []));
      return (
        <ul className="space-y-1 text-sm">
          {(content.options ?? []).map((o) => (
            <li key={o.id} className={`flex items-center gap-2 ${picked.has(o.id) ? "font-medium" : "text-muted-foreground"}`}>
              <span className="w-4">{picked.has(o.id) ? "●" : "○"}</span>
              {o.text}
              {correct.has(o.id) ? <span className="text-xs text-success">correct</span> : null}
            </li>
          ))}
        </ul>
      );
    }
    case "true_false":
      return typeof response?.value === "boolean" ? (
        <p className="text-sm">
          Answered <strong>{response.value ? "True" : "False"}</strong>
          <span className="text-muted-foreground"> · correct: {k?.correct ? "True" : "False"}</span>
        </p>
      ) : (
        blank
      );
    case "numeric":
      return typeof response?.value === "number" ? (
        <p className="text-sm">
          Answered <strong>{response.value}</strong>
          <span className="text-muted-foreground">
            {" "}
            · correct: {String(k?.value)}
            {k?.tolerance ? ` ± ${String(k.tolerance)}` : ""}
          </span>
        </p>
      ) : (
        blank
      );
    case "short_answer":
      return typeof response?.text === "string" && response.text.trim() ? (
        <p className="text-sm">
          Answered <strong>{response.text}</strong>
          <span className="text-muted-foreground"> · accepts: {((k?.accepted as string[]) ?? []).join(" / ")}</span>
        </p>
      ) : (
        blank
      );
    case "essay":
      return (
        <div className="space-y-2">
          {typeof response?.text === "string" && response.text.trim() ? (
            <div className="whitespace-pre-wrap rounded-lg bg-muted/60 p-3 text-sm leading-relaxed">{response.text}</div>
          ) : (
            blank
          )}
          {k?.guide ? <p className="text-xs text-success">Marking guide: {String(k.guide)}</p> : null}
        </div>
      );
    case "coding": {
      const language = response?.language as string | undefined;
      return typeof response?.code === "string" && response.code.trim() ? (
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">
            {language && isCodeLanguage(language) ? CODE_LANGUAGES[language].label : language ?? "Code"}
          </p>
          <pre className="max-h-96 overflow-auto rounded-lg bg-[#1e1e1e] p-3 text-xs text-slate-100">{response.code}</pre>
        </div>
      ) : (
        blank
      );
    }
    default:
      return blank;
  }
}
