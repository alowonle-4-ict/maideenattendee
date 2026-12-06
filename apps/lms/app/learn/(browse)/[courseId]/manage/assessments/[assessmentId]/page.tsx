import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { loadCourse } from "@/lib/courses";
import type { AnswerKey, Option } from "@/lib/grading";
import { toLagosInput } from "@/lib/lagos-time";
import { describeKey } from "@/lib/question-input";

import { ConfirmButton } from "@/components/confirm-button";
import { removeQuestion } from "../actions";
import { AddCodingQuestionForm, AddQuestionForm, AssessmentSettingsForm } from "../forms";
import { CODE_LANGUAGES, isCodeLanguage } from "@/lib/code-languages";
import { isJudgeConfigured } from "@/lib/judge0";

export const metadata: Metadata = { title: "Edit quiz" };

type Params = { params: Promise<{ courseId: string; assessmentId: string }> };

const TYPE_LABELS: Record<string, string> = {
  single_choice: "Single choice",
  multiple_choice: "Multiple choice",
  true_false: "True / false",
  short_answer: "Short answer",
  numeric: "Numeric",
  coding: "Coding",
  essay: "Essay",
};

export default async function EditAssessmentPage({ params }: Params) {
  const { courseId, assessmentId } = await params;
  const { supabase, course, canManage } = await loadCourse(courseId);
  if (!canManage) notFound();
  const lms = supabase.schema("lms");

  // Managers can read questions, keys and every attempt under lms RLS.
  const { data: assessment } = await lms
    .from("assessments")
    .select("*")
    .eq("id", assessmentId)
    .eq("course_id", courseId)
    .maybeSingle();
  if (!assessment) notFound();

  const [{ data: items }, { data: attempts }] = await Promise.all([
    lms
      .from("assessment_items")
      .select("id, position, question:questions(id, type, prompt, points, content, question_keys(answer), coding_problems(languages, compare_mode, time_limit_ms, test_cases(is_sample)))")
      .eq("assessment_id", assessmentId)
      .order("position"),
    lms
      .from("attempts")
      .select("id, student_id, attempt_number, status, score, max_score, submitted_at")
      .eq("assessment_id", assessmentId)
      .neq("status", "in_progress")
      .order("submitted_at", { ascending: false })
      .limit(200),
  ]);

  const studentIds = [...new Set((attempts ?? []).map((a) => a.student_id as string))];
  const { data: students } = studentIds.length
    ? await supabase.from("profiles").select("id, full_name, matric_number").in("id", studentIds)
    : { data: [] };
  const studentById = new Map((students ?? []).map((s) => [s.id as string, s]));

  type Item = {
    id: string;
    question: {
      id: string;
      type: string;
      prompt: string;
      points: number;
      content: { options?: Option[] };
      question_keys: { answer: AnswerKey } | { answer: AnswerKey }[] | null;
      coding_problems: CodingRow | CodingRow[] | null;
    } | null;
  };

  return (
    <main className="container max-w-3xl space-y-10 py-10">
      <div className="space-y-1">
        <Link href={`/learn/${course.id}/manage/assessments`} className="text-sm text-muted-foreground hover:underline">
          ← Quizzes
        </Link>
        <h1 className="font-display text-3xl font-bold">{assessment.title}</h1>
        <div className="flex flex-wrap gap-5 text-sm">
          <Link href={`/learn/${course.id}/assessments/${assessmentId}`} className="hover:underline">
            Preview as a student →
          </Link>
          <Link href={`/learn/${course.id}/manage/assessments/generate?quiz=${assessmentId}`} className="hover:underline">
            Generate questions from notes →
          </Link>
          <a href={`/learn/${course.id}/manage/assessments/${assessmentId}/export`} className="hover:underline">
            Export CSV
          </a>
          <Link href={`/learn/${course.id}/manage/assessments/${assessmentId}/print`} className="hover:underline">
            Print / PDF
          </Link>
          <Link href={`/learn/${course.id}/manage/assessments/${assessmentId}/marking`} className="font-medium text-primary hover:underline">
            Marking
            {(attempts ?? []).filter((a) => a.status === "submitted").length
              ? ` (${(attempts ?? []).filter((a) => a.status === "submitted").length} waiting)`
              : ""}{" "}
            →
          </Link>
        </div>
      </div>

      <section className="space-y-3 rounded-xl border bg-card p-5">
        <h2 className="font-semibold">Settings</h2>
        <AssessmentSettingsForm
          courseId={course.id}
          assessmentId={assessmentId}
          values={{
            title: assessment.title,
            instructions: assessment.instructions ?? "",
            timeLimit: assessment.time_limit_minutes?.toString() ?? "",
            maxAttempts: String(assessment.max_attempts),
            passMark: assessment.pass_mark?.toString() ?? "",
            opensAt: toLagosInput(assessment.opens_at),
            closesAt: toLagosInput(assessment.closes_at),
            shuffleQuestions: assessment.shuffle_questions,
            shuffleOptions: assessment.shuffle_options,
            isPublished: assessment.is_published,
          }}
        />
      </section>

      <section className="space-y-4">
        <h2 className="font-semibold">Questions</h2>
        {(items ?? []).length > 0 ? (
          <ol className="space-y-3">
            {((items ?? []) as unknown as Item[]).map((item, index) => {
              const q = item.question;
              if (!q) return null;
              const keyRow = Array.isArray(q.question_keys) ? q.question_keys[0] : q.question_keys;
              return (
                <li key={item.id} className="space-y-2 rounded-xl border bg-card p-4">
                  <div className="flex items-start justify-between gap-3">
                    <p className="whitespace-pre-wrap text-sm font-medium">
                      <span className="text-muted-foreground">{index + 1}. </span>
                      {q.prompt}
                    </p>
                    <form action={removeQuestion}>
                      <input type="hidden" name="courseId" value={course.id} />
                      <input type="hidden" name="assessmentId" value={assessmentId} />
                      <input type="hidden" name="itemId" value={item.id} />
                      <input type="hidden" name="questionId" value={q.id} />
                      <ConfirmButton
                        message="Remove this question from the quiz?"
                        className="rounded-md border px-2 py-1 text-xs text-destructive hover:bg-muted"
                      >
                        Remove
                      </ConfirmButton>
                    </form>
                  </div>
                  {q.content.options ? (
                    <ul className="ml-5 list-[lower-alpha] text-sm text-muted-foreground">
                      {q.content.options.map((o) => (
                        <li key={o.id}>{o.text}</li>
                      ))}
                    </ul>
                  ) : null}
                  <p className="text-xs text-muted-foreground">
                    {TYPE_LABELS[q.type] ?? q.type} · {Number(q.points)} mark{Number(q.points) === 1 ? "" : "s"} ·{" "}
                    <span className="text-success">{q.type === "coding" ? describeCoding(q.coding_problems) : describeKey(q.type, q.content, keyRow?.answer ?? null)}</span>
                  </p>
                </li>
              );
            })}
          </ol>
        ) : (
          <p className="text-sm text-muted-foreground">No questions yet. Add the first one below.</p>
        )}
        <AddQuestionForm courseId={course.id} assessmentId={assessmentId} />
        <details className="group">
          <summary className="cursor-pointer text-sm font-medium text-primary hover:underline">+ Add a coding question</summary>
          <div className="pt-3">
            <AddCodingQuestionForm courseId={course.id} assessmentId={assessmentId} runnerReady={isJudgeConfigured()} />
          </div>
        </details>
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">Results</h2>
        {(attempts ?? []).length > 0 ? (
          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full text-sm">
              <thead className="border-b text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2 font-medium">Student</th>
                  <th className="px-4 py-2 font-medium">Attempt</th>
                  <th className="px-4 py-2 font-medium">Score</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {(attempts ?? []).map((a) => {
                  const s = studentById.get(a.student_id as string);
                  const pct = a.score !== null && a.max_score ? Math.round((Number(a.score) / Number(a.max_score)) * 100) : null;
                  return (
                    <tr key={a.id as string}>
                      <td className="px-4 py-2">
                        {(s?.full_name as string) ?? "Student"}
                        {s?.matric_number ? <span className="text-muted-foreground"> · {s.matric_number as string}</span> : null}
                      </td>
                      <td className="px-4 py-2">{a.attempt_number as number}</td>
                      <td className="px-4 py-2">
                        {a.status === "submitted"
                          ? (
                              <Link
                                href={`/learn/${course.id}/manage/assessments/${assessmentId}/marking/${a.id}`}
                                className="font-medium text-warning hover:underline"
                              >
                                Needs marking →
                              </Link>
                            )
                          : pct !== null
                            ? `${a.score} / ${a.max_score} (${pct}%)`
                            : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No submitted attempts yet.</p>
        )}
      </section>
    </main>
  );
}

type CodingRow = { languages: string[]; compare_mode: string; time_limit_ms: number; test_cases: { is_sample: boolean }[] };

function describeCoding(rows: CodingRow | CodingRow[] | null) {
  const row = Array.isArray(rows) ? rows[0] : rows;
  if (!row) return "No coding settings";
  const names = row.languages.map((l) => (isCodeLanguage(l) ? CODE_LANGUAGES[l].label : l)).join(", ");
  const samples = row.test_cases.filter((t) => t.is_sample).length;
  const hidden = row.test_cases.length - samples;
  return `${names} · ${samples} sample + ${hidden} hidden tests · ${row.time_limit_ms} ms`;
}
