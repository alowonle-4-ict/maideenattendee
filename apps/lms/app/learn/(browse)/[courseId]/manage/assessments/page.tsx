import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { loadCourse } from "@/lib/courses";

import { CreateAssessmentForm } from "./forms";

export const metadata: Metadata = { title: "Quizzes" };

type Params = { params: Promise<{ courseId: string }> };

export default async function ManageAssessmentsPage({ params }: Params) {
  const { courseId } = await params;
  const { supabase, course, canManage } = await loadCourse(courseId);
  if (!canManage) notFound();

  const { data: assessments } = await supabase
    .schema("lms")
    .from("assessments")
    .select("id, title, is_published, time_limit_minutes, max_attempts, assessment_items(count)")
    .eq("course_id", courseId)
    .order("created_at");

  return (
    <main className="container max-w-3xl space-y-8 py-10">
      <div className="space-y-1">
        <Link href={`/learn/${course.id}/manage`} className="text-sm text-muted-foreground hover:underline">
          ← Manage {course.code}
        </Link>
        <h1 className="font-display text-3xl font-bold">Quizzes</h1>
        <Link
          href={`/learn/${course.id}/manage/assessments/generate`}
          className="inline-flex items-center gap-1 pt-2 text-sm font-medium text-primary hover:underline"
        >
          Generate questions from your notes with AI →
        </Link>
      </div>

      {(assessments ?? []).length > 0 ? (
        <ul className="divide-y rounded-xl border bg-card">
          {(assessments ?? []).map((a) => {
            const count = (a.assessment_items as unknown as { count: number }[])?.[0]?.count ?? 0;
            return (
              <li key={a.id as string}>
                <Link
                  href={`/learn/${course.id}/manage/assessments/${a.id}`}
                  className="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-muted/60"
                >
                  <span className="flex-1 font-medium">{a.title as string}</span>
                  <span className="text-xs text-muted-foreground">
                    {count} question{count === 1 ? "" : "s"}
                    {a.time_limit_minutes ? ` · ${a.time_limit_minutes} min` : ""}
                  </span>
                  <span className={`text-xs ${a.is_published ? "text-success" : "text-warning"}`}>
                    {a.is_published ? "Published" : "Draft"}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No quizzes yet.</p>
      )}

      <section className="space-y-2">
        <h2 className="font-semibold">New quiz</h2>
        <CreateAssessmentForm courseId={course.id} />
      </section>
    </main>
  );
}
