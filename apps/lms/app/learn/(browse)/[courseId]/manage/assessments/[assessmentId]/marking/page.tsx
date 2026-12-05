import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { loadCourse } from "@/lib/courses";

export const metadata: Metadata = { title: "Marking" };

type Params = {
  params: Promise<{ courseId: string; assessmentId: string }>;
  searchParams: Promise<{ done?: string }>;
};

const when = new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Lagos" });

export default async function MarkingQueuePage({ params, searchParams }: Params) {
  const { courseId, assessmentId } = await params;
  const { done } = await searchParams;
  const { supabase, course, canManage } = await loadCourse(courseId);
  if (!canManage) notFound();
  const lms = supabase.schema("lms");

  const [{ data: assessment }, { data: attempts }] = await Promise.all([
    lms.from("assessments").select("id, title").eq("id", assessmentId).eq("course_id", courseId).maybeSingle(),
    lms
      .from("attempts")
      .select("id, student_id, attempt_number, status, score, max_score, submitted_at")
      .eq("assessment_id", assessmentId)
      .neq("status", "in_progress")
      .order("submitted_at", { ascending: true })
      .limit(500),
  ]);
  if (!assessment) notFound();

  const studentIds = [...new Set((attempts ?? []).map((a) => a.student_id as string))];
  const { data: students } = studentIds.length
    ? await supabase.from("profiles").select("id, full_name, matric_number").in("id", studentIds)
    : { data: [] };
  const studentById = new Map((students ?? []).map((s) => [s.id as string, s]));

  const waiting = (attempts ?? []).filter((a) => a.status === "submitted");
  const marked = (attempts ?? []).filter((a) => a.status === "graded").reverse();

  const row = (a: NonNullable<typeof attempts>[number]) => {
    const s = studentById.get(a.student_id as string);
    return (
      <li key={a.id as string}>
        <Link
          href={`/learn/${courseId}/manage/assessments/${assessmentId}/marking/${a.id}`}
          className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm hover:bg-muted/60"
        >
          <span className="min-w-0 flex-1">
            <span className="font-medium">{(s?.full_name as string) ?? "Student"}</span>
            {s?.matric_number ? <span className="text-muted-foreground"> · {s.matric_number as string}</span> : null}
            <span className="block text-xs text-muted-foreground">
              Attempt {a.attempt_number as number}
              {a.submitted_at ? ` · ${when.format(new Date(a.submitted_at as string))}` : ""}
            </span>
          </span>
          <span className="text-muted-foreground">
            {a.score ?? 0} / {a.max_score ?? "—"}
          </span>
          <span className={`text-xs font-medium ${a.status === "submitted" ? "text-warning" : "text-success"}`}>
            {a.status === "submitted" ? "Mark" : "Review"} →
          </span>
        </Link>
      </li>
    );
  };

  return (
    <main className="container max-w-3xl space-y-8 py-10">
      <div className="space-y-1">
        <Link href={`/learn/${course.id}/manage/assessments/${assessmentId}`} className="text-sm text-muted-foreground hover:underline">
          ← {assessment.title as string}
        </Link>
        <h1 className="font-display text-3xl font-bold">Marking</h1>
        <p className="text-muted-foreground">
          {waiting.length === 0 ? "Nothing is waiting for marking." : `${waiting.length} attempt${waiting.length === 1 ? "" : "s"} waiting for marking.`}
        </p>
      </div>

      {done ? (
        <p role="status" className="rounded-lg bg-success/10 p-3 text-sm text-success">
          All caught up: every submitted attempt is marked.
        </p>
      ) : null}

      <section className="space-y-2">
        <h2 className="font-semibold">Waiting for marking</h2>
        {waiting.length ? (
          <ul className="divide-y rounded-xl border bg-card">{waiting.map(row)}</ul>
        ) : (
          <p className="text-sm text-muted-foreground">None.</p>
        )}
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold">Marked</h2>
        <p className="text-xs text-muted-foreground">Open one to change marks or add feedback.</p>
        {marked.length ? (
          <ul className="divide-y rounded-xl border bg-card">{marked.map(row)}</ul>
        ) : (
          <p className="text-sm text-muted-foreground">None yet.</p>
        )}
      </section>
    </main>
  );
}
