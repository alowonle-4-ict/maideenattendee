import { FileText } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PeerFeedback } from "@/components/peer-feedback";
import { formatBytes } from "@/lib/assignment-files";
import { whenFormat } from "@/lib/assignments";
import { loadCourse } from "@/lib/courses";
import { createAdminClient } from "@/lib/supabase/admin";

import { GradeForm } from "../../../forms";

export const metadata: Metadata = { title: "Mark submission" };

type Params = { params: Promise<{ courseId: string; assignmentId: string; submissionId: string }> };

export default async function MarkSubmissionPage({ params }: Params) {
  const { courseId, assignmentId, submissionId } = await params;
  const { supabase, course, canManage } = await loadCourse(courseId);
  if (!canManage) notFound();
  const lms = supabase.schema("lms");

  const [{ data: assignment }, { data: submission }] = await Promise.all([
    lms.from("assignments").select("id, title, max_points, due_at").eq("id", assignmentId).eq("course_id", courseId).maybeSingle(),
    lms
      .from("assignment_submissions")
      .select("id, student_id, comment, submitted_at, is_late, score, feedback, graded_at, assignment_files(id, file_name, size_bytes)")
      .eq("id", submissionId)
      .eq("assignment_id", assignmentId)
      .maybeSingle(),
  ]);
  if (!assignment || !submission) notFound();
  // Names via the service role (staff access already checked above).
  const { data: student } = await createAdminClient()
    .from("profiles")
    .select("full_name, matric_number")
    .eq("id", submission.student_id as string)
    .maybeSingle();
  const [{ data: peerSettings }, { data: peerData }] = await Promise.all([
    lms.from("peer_review_settings").select("criteria").eq("assignment_id", assignmentId).maybeSingle(),
    lms.from("peer_reviews").select("id, reviewer_id, scores, comment, submitted_at").eq("submission_id", submissionId).not("submitted_at", "is", null),
  ]);
  const peerReviews = (peerData ?? []) as { id: string; reviewer_id: string; scores: number[]; comment: string }[];
  const { data: reviewers } = peerReviews.length
    ? await createAdminClient().from("profiles").select("id, full_name").in("id", peerReviews.map((r) => r.reviewer_id))
    : { data: [] };
  const reviewerName = new Map((reviewers ?? []).map((p) => [p.id as string, (p.full_name as string) ?? "Student"]));
  const files = (submission.assignment_files as unknown as { id: string; file_name: string; size_bytes: number }[]) ?? [];
  const maxPoints = Number(assignment.max_points);

  return (
    <main className="container max-w-3xl space-y-8 py-10">
      <div className="space-y-1">
        <Link href={`/learn/${course.id}/manage/assignments/${assignmentId}`} className="text-sm text-muted-foreground hover:underline">
          ← {assignment.title as string}
        </Link>
        <h1 className="font-display text-3xl font-bold">{(student?.full_name as string) ?? "Student"}</h1>
        <p className="text-muted-foreground">
          {student?.matric_number ? `${student.matric_number as string} · ` : ""}
          Submitted {whenFormat.format(new Date(submission.submitted_at as string))}
          {submission.is_late ? " · " : ""}
          {submission.is_late ? <span className="font-semibold text-amber-700">Late</span> : null}
        </p>
      </div>

      <section className="space-y-3 rounded-xl border bg-card p-5">
        <h2 className="font-semibold">Files</h2>
        {files.length ? (
          <ul className="divide-y rounded-lg border">
            {files.map((f) => (
              <li key={f.id}>
                <a
                  href={`/learn/${course.id}/assignments/${assignmentId}/files/${f.id}`}
                  className="flex items-center gap-3 px-3 py-2.5 text-sm hover:bg-muted/60"
                >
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
        {submission.comment ? (
          <div className="space-y-1">
            <h3 className="text-sm font-semibold">Student&apos;s comment</h3>
            <p className="whitespace-pre-wrap rounded-lg bg-muted/40 p-3 text-sm">{submission.comment as string}</p>
          </div>
        ) : null}
      </section>

      {peerSettings ? (
        <section className="space-y-3 rounded-xl border bg-card p-5">
          <h2 className="font-semibold">Peer reviews</h2>
          {peerReviews.length ? (
            <PeerFeedback
              criteria={peerSettings.criteria as string[]}
              reviews={peerReviews.map((r) => ({ key: r.id, reviewer: reviewerName.get(r.reviewer_id) ?? "Student", scores: r.scores, comment: r.comment }))}
            />
          ) : (
            <p className="text-sm text-muted-foreground">No peer reviews of this work yet.</p>
          )}
          <p className="text-xs text-muted-foreground">The student sees these scores and comments without reviewers&apos; names.</p>
        </section>
      ) : null}

      <section className="space-y-3 rounded-xl border bg-card p-5">
        <h2 className="font-semibold">Mark and feedback</h2>
        <GradeForm
          courseId={course.id}
          assignmentId={assignmentId}
          submissionId={submissionId}
          maxPoints={maxPoints}
          score={submission.score === null ? null : Number(submission.score)}
          feedback={(submission.feedback as string | null) ?? ""}
        />
      </section>
    </main>
  );
}
