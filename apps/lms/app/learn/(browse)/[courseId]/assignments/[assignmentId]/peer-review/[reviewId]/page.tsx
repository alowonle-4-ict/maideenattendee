import { FileText } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";

import { formatBytes } from "@/lib/assignment-files";
import { whenFormat } from "@/lib/assignments";
import { loadCourse } from "@/lib/courses";
import { sanitizeLessonHtml } from "@/lib/rich-text";

import { PeerReviewForm } from "../review-form";

export const metadata: Metadata = { title: "Peer review" };

type Task = { review_id: string; submission_id: string; submission_comment: string | null; scores: number[] | null; comment: string | null; submitted_at: string | null };

/** One classmate's work to review, shown without their name. */
export default async function PeerReviewPage({ params }: { params: Promise<{ courseId: string; assignmentId: string; reviewId: string }> }) {
  const { courseId, assignmentId, reviewId } = await params;
  if (!z.string().uuid().safeParse(reviewId).success) notFound();
  const { supabase, course } = await loadCourse(courseId);
  const lms = supabase.schema("lms");
  const [{ data: a }, { data: settings }, { data: taskData }] = await Promise.all([
    lms.from("assignments").select("title, instructions").eq("id", assignmentId).eq("course_id", courseId).maybeSingle(),
    lms.from("peer_review_settings").select("criteria, due_at").eq("assignment_id", assignmentId).maybeSingle(),
    lms.rpc("my_peer_review_tasks", { p_assignment_id: assignmentId }),
  ]);
  const tasks = (taskData ?? []) as Task[];
  const index = tasks.findIndex((t) => t.review_id === reviewId);
  const task = tasks[index];
  if (!a || !settings || !task) notFound();
  // RLS lets an assigned reviewer read the files of the work they review.
  const { data: fileData } = await lms.from("assignment_files").select("id, file_name, size_bytes").eq("submission_id", task.submission_id).order("created_at");
  const files = (fileData ?? []) as { id: string; file_name: string; size_bytes: number }[];
  const dueAt = (settings.due_at as string | null) ?? null;
  const closed = dueAt ? Date.now() > Date.parse(dueAt) : false;

  return (
    <main className="container max-w-3xl space-y-6 py-10">
      <div className="space-y-1">
        <Link href={`/learn/${course.id}/assignments/${assignmentId}`} className="text-sm text-muted-foreground hover:underline">
          ← {a.title as string}
        </Link>
        <h1 className="font-display text-3xl font-bold">Review: classmate {index + 1}</h1>
        <p className="text-sm text-muted-foreground">
          Reviews are anonymous both ways.
          {dueAt ? ` Due ${whenFormat.format(new Date(dueAt))}${closed ? " (closed)" : ""}.` : ""}
        </p>
      </div>

      {a.instructions ? (
        <details className="rounded-xl border bg-card p-4">
          <summary className="cursor-pointer text-sm font-semibold">Assignment instructions</summary>
          <div className="lesson-content mt-3" dangerouslySetInnerHTML={{ __html: sanitizeLessonHtml(a.instructions as string) }} />
        </details>
      ) : null}

      <section className="space-y-3 rounded-xl border bg-card p-5">
        <h2 className="font-semibold">Their work</h2>
        {files.length ? (
          <ul className="divide-y rounded-lg border">
            {files.map((f) => (
              <li key={f.id}>
                <a href={`/learn/${course.id}/assignments/${assignmentId}/files/${f.id}`} className="flex items-center gap-3 px-3 py-2.5 text-sm hover:bg-muted/60">
                  <FileText className="h-4 w-4 text-muted-foreground" aria-hidden />
                  <span className="flex-1 font-medium text-primary">{f.file_name}</span>
                  <span className="text-xs text-muted-foreground">{formatBytes(Number(f.size_bytes))}</span>
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No files.</p>
        )}
        {task.submission_comment ? <p className="whitespace-pre-wrap rounded-lg bg-muted/40 p-3 text-sm">{task.submission_comment}</p> : null}
      </section>

      <section className="space-y-3 rounded-xl border bg-card p-5">
        <h2 className="font-semibold">Your review</h2>
        {closed ? <p className="text-sm text-muted-foreground">The review deadline has passed{task.submitted_at ? "" : ", and this review wasn't submitted"}.</p> : null}
        <PeerReviewForm
          courseId={course.id}
          assignmentId={assignmentId}
          reviewId={reviewId}
          criteria={settings.criteria as string[]}
          scores={task.scores}
          comment={task.comment ?? ""}
          readOnly={closed}
        />
      </section>
    </main>
  );
}
