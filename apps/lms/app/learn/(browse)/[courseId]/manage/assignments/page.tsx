import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { whenFormat } from "@/lib/assignments";
import { loadCourse } from "@/lib/courses";

import { CreateAssignmentForm } from "./forms";

export const metadata: Metadata = { title: "Assignments" };

type Params = { params: Promise<{ courseId: string }> };

export default async function ManageAssignmentsPage({ params }: Params) {
  const { courseId } = await params;
  const { supabase, course, canManage } = await loadCourse(courseId);
  if (!canManage) notFound();

  const { data: assignments } = await supabase
    .schema("lms")
    .from("assignments")
    .select("id, title, due_at, is_published, assignment_submissions(status)")
    .eq("course_id", courseId)
    .order("due_at", { ascending: true, nullsFirst: false })
    .order("created_at");

  return (
    <main className="container max-w-3xl space-y-8 py-10">
      <div className="space-y-1">
        <Link href={`/learn/${course.id}/manage`} className="text-sm text-muted-foreground hover:underline">
          ← Manage {course.code}
        </Link>
        <h1 className="font-display text-3xl font-bold">Assignments</h1>
        <p className="text-muted-foreground">Students upload their work as files; you mark it and give feedback.</p>
      </div>

      {(assignments ?? []).length ? (
        <ul className="divide-y rounded-xl border bg-card">
          {(assignments ?? []).map((a) => {
            const subs = (a.assignment_submissions as unknown as { status: string }[]) ?? [];
            const toMark = subs.filter((s) => s.status === "submitted").length;
            return (
              <li key={a.id as string}>
                <Link href={`/learn/${course.id}/manage/assignments/${a.id}`} className="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-muted/60">
                  <span className="flex-1 font-medium">{a.title as string}</span>
                  <span className="text-xs text-muted-foreground">
                    {a.due_at ? `Due ${whenFormat.format(new Date(a.due_at as string))}` : "No due date"} · {subs.length} submitted
                    {toMark ? ` · ${toMark} to mark` : ""}
                  </span>
                  <span className={`text-xs ${a.is_published ? "text-success" : "text-warning"}`}>{a.is_published ? "Published" : "Draft"}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No assignments yet.</p>
      )}

      <section className="space-y-3 rounded-xl border bg-card p-5">
        <h2 className="font-semibold">New assignment</h2>
        <CreateAssignmentForm courseId={course.id} />
      </section>
    </main>
  );
}
