import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { loadCourse } from "@/lib/courses";
import { emailConfigured } from "@/lib/email";
import { loadRoster } from "@/lib/roster";

import { ComposeForm, type Student } from "../compose-form";

export const metadata: Metadata = { title: "New message" };

/** Write a private message to chosen students. `?to=id,id` preselects students (e.g. from the progress report). */
export default async function NewMessagePage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams?: Promise<{ to?: string }>;
}) {
  const { courseId } = await params;
  const { to } = (await searchParams) ?? {};
  const { course, canManage } = await loadCourse(courseId);
  if (!canManage) notFound();
  const roster = await loadRoster(course.id);
  const students: Student[] = roster
    .map((r) => ({ id: r.studentId, name: r.name, matric: r.matric, progress: r.progressPercent }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const preselected = (to ?? "").split(",").filter((id) => /^[0-9a-f-]{36}$/i.test(id)).slice(0, 2000);

  return (
    <main className="container max-w-3xl space-y-6 py-10">
      <div className="space-y-1">
        <Link href={`/learn/${course.id}/manage/messages`} className="text-sm text-muted-foreground hover:underline">
          ← Messages
        </Link>
        <h1 className="font-display text-3xl font-bold">New message</h1>
        <p className="text-muted-foreground">Students see it in their LMS inbox and can reply to you privately.</p>
      </div>
      {students.length === 0 ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">No students are registered for {course.code} yet.</p>
      ) : (
        <section className="rounded-xl border bg-card p-5">
          <ComposeForm courseId={course.id} students={students} preselected={preselected} emailed={emailConfigured()} />
        </section>
      )}
    </main>
  );
}
