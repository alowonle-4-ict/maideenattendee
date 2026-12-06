import { CalendarClock, CheckCircle2, FileText, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PeerFeedback } from "@/components/peer-feedback";
import { formatBytes } from "@/lib/assignment-files";
import { whenFormat } from "@/lib/assignments";
import { loadCourse } from "@/lib/courses";
import { sanitizeLessonHtml } from "@/lib/rich-text";

import { SubmitForm } from "./submit-form";

export const metadata: Metadata = { title: "Assignment" };

type Params = { params: Promise<{ courseId: string; assignmentId: string }>; searchParams?: Promise<{ reviewed?: string }> };

export default async function AssignmentPage({ params, searchParams }: Params) {
  const { courseId, assignmentId } = await params;
  const { reviewed } = (await searchParams) ?? {};
  const { supabase, user, course, canManage } = await loadCourse(courseId);
  const lms = supabase.schema("lms");

  // RLS: students see published assignments only; staff see all.
  const [{ data: a }, { data: submission }, { data: registration }, { data: peerSettings }, { data: taskData }, { data: feedbackData }] = await Promise.all([
    lms.from("assignments").select("*").eq("id", assignmentId).eq("course_id", courseId).maybeSingle(),
    lms
      .from("assignment_submissions")
      .select("id, comment, status, submitted_at, is_late, score, feedback, graded_at, assignment_files(id, file_name, size_bytes)")
      .eq("assignment_id", assignmentId)
      .eq("student_id", user.id)
      .maybeSingle(),
    supabase.from("course_registrations").select("course_id").eq("course_id", courseId).eq("student_id", user.id).eq("status", "registered").maybeSingle(),
    lms.from("peer_review_settings").select("criteria, reviews_per_student, due_at").eq("assignment_id", assignmentId).maybeSingle(),
    lms.rpc("my_peer_review_tasks", { p_assignment_id: assignmentId }),
    lms.rpc("my_peer_feedback", { p_assignment_id: assignmentId }),
  ]);
  const tasks = (taskData ?? []) as { review_id: string; submitted_at: string | null }[];
  const feedback = (feedbackData ?? []) as { scores: number[]; comment: string; submitted_at: string }[];
  const peerDue = (peerSettings?.due_at as string | null | undefined) ?? null;
  const peerClosed = peerDue ? Date.now() > Date.parse(peerDue) : false;
  if (!a) notFound();

  const maxPoints = Number(a.max_points);
  const dueAt = a.due_at as string | null;
  const pastDue = dueAt ? Date.now() > Date.parse(dueAt) : false;
  const closed = pastDue && !a.allow_late;
  const graded = submission?.status === "graded";
  const canSubmit = Boolean(registration) && Boolean(a.is_published) && !closed && !graded;
  const files = (submission?.assignment_files as unknown as { id: string; file_name: string; size_bytes: number }[] | undefined) ?? [];

  return (
    <main className="container max-w-3xl space-y-8 py-10">
      <div className="space-y-2">
        <Link href={`/learn/${course.id}`} className="text-sm text-muted-foreground hover:underline">
          ← {course.code}
        </Link>
        <h1 className="font-display text-3xl font-bold">{a.title as string}</h1>
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
          <span>{maxPoints} marks</span>
          <span className="inline-flex items-center gap-1.5">
            <CalendarClock className="h-4 w-4" aria-hidden />
            {dueAt ? `Due ${whenFormat.format(new Date(dueAt))}` : "No due date"}
            {pastDue ? (a.allow_late ? " · late work accepted" : " · closed") : ""}
          </span>
          {!a.is_published ? <span className="text-warning">Draft (students can&apos;t see it)</span> : null}
        </div>
        {canManage ? (
          <Link href={`/learn/${course.id}/manage/assignments/${assignmentId}`} className="text-sm font-medium text-primary hover:underline">
            Manage and mark →
          </Link>
        ) : null}
      </div>

      {a.instructions ? (
        <article className="lesson-content rounded-xl border bg-card p-5" dangerouslySetInnerHTML={{ __html: sanitizeLessonHtml(a.instructions as string) }} />
      ) : null}

      {graded ? (
        <section className="space-y-2 rounded-xl border border-success/40 bg-success/5 p-5" aria-labelledby="mark-heading">
          <h2 id="mark-heading" className="flex items-center gap-2 font-semibold text-success">
            <CheckCircle2 className="h-5 w-5" aria-hidden /> Marked: {Number(submission!.score)} / {maxPoints}
          </h2>
          {submission!.feedback ? <p className="whitespace-pre-wrap text-sm">{submission!.feedback as string}</p> : null}
        </section>
      ) : null}

      {submission ? (
        <section className="space-y-3 rounded-xl border bg-card p-5" aria-labelledby="sub-heading">
          <h2 id="sub-heading" className="font-semibold">
            Your submission
          </h2>
          <p className="text-sm text-muted-foreground">
            Submitted {whenFormat.format(new Date(submission.submitted_at as string))}
            {submission.is_late ? <span className="ml-2 font-semibold text-amber-700">Late</span> : null}
            {!graded ? " · waiting to be marked" : ""}
          </p>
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
          {submission.comment ? <p className="whitespace-pre-wrap rounded-lg bg-muted/40 p-3 text-sm">{submission.comment as string}</p> : null}
        </section>
      ) : null}

      {peerSettings && (registration || tasks.length) ? (
        <section className="space-y-3 rounded-xl border bg-card p-5" aria-labelledby="peer-heading">
          <h2 id="peer-heading" className="flex items-center gap-2 font-semibold">
            <Users className="h-5 w-5 text-primary" aria-hidden /> Peer review
          </h2>
          {reviewed ? <p role="status" className="text-sm text-success">Review saved. Thank you!</p> : null}
          {tasks.length ? (
            <>
              <p className="text-sm text-muted-foreground">
                Review {tasks.length} classmate{tasks.length === 1 ? "'s" : "s'"} work. They won't see your name, and you won't see theirs.
                {peerDue ? ` Due ${whenFormat.format(new Date(peerDue))}${peerClosed ? " (closed)" : ""}.` : ""}
              </p>
              <ul className="divide-y rounded-lg border">
                {tasks.map((t, i) => (
                  <li key={t.review_id}>
                    <Link href={`/learn/${course.id}/assignments/${assignmentId}/peer-review/${t.review_id}`} className="flex items-center gap-3 px-3 py-2.5 text-sm hover:bg-muted/60">
                      <span className="flex-1 font-medium text-primary">Classmate {i + 1}</span>
                      {t.submitted_at ? (
                        <span className="inline-flex items-center gap-1 text-xs text-success">
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> Done
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground">{peerClosed ? "Missed" : "To do"}</span>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              This assignment has peer review. Once you&apos;ve submitted and your lecturer assigns reviewers, you&apos;ll review {peerSettings.reviews_per_student as number} classmate
              {peerSettings.reviews_per_student === 1 ? "'s" : "s'"} work here, anonymously.
            </p>
          )}
          {feedback.length ? (
            <div className="space-y-2 border-t pt-4">
              <h3 className="font-semibold">Feedback from classmates</h3>
              <PeerFeedback
                criteria={peerSettings.criteria as string[]}
                reviews={feedback.map((f, i) => ({ key: String(i), scores: f.scores, comment: f.comment }))}
              />
            </div>
          ) : null}
        </section>
      ) : null}

      {canSubmit ? (
        <section className="space-y-3 rounded-xl border bg-card p-5" aria-labelledby="submit-heading">
          <h2 id="submit-heading" className="font-semibold">
            {submission ? "Resubmit" : "Submit your work"}
          </h2>
          {pastDue ? <p className="text-sm text-amber-700">The due date has passed. You can still submit, but it will be marked as late.</p> : null}
          <SubmitForm
            courseId={course.id}
            assignmentId={assignmentId}
            maxFiles={a.max_files as number}
            resubmit={Boolean(submission)}
            defaultComment={(submission?.comment as string | null) ?? ""}
          />
        </section>
      ) : !registration && !canManage ? null : closed && !submission && registration ? (
        <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">The deadline has passed and this assignment no longer accepts submissions.</p>
      ) : canManage && !registration ? (
        <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">Students enrolled in the course submit their work here.</p>
      ) : null}
    </main>
  );
}
