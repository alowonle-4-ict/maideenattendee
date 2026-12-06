import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ConfirmButton } from "@/components/confirm-button";
import { loadSubmissionOverview, whenFormat } from "@/lib/assignments";
import { loadCourse } from "@/lib/courses";
import { toLagosInput } from "@/lib/lagos-time";

import { deleteAssignment } from "../actions";
import { AssignmentSettingsForm } from "../forms";

export const metadata: Metadata = { title: "Edit assignment" };

type Params = { params: Promise<{ courseId: string; assignmentId: string }> };

export default async function EditAssignmentPage({ params }: Params) {
  const { courseId, assignmentId } = await params;
  const { supabase, course, canManage } = await loadCourse(courseId);
  if (!canManage) notFound();

  const { data: assignment } = await supabase
    .schema("lms")
    .from("assignments")
    .select("*")
    .eq("id", assignmentId)
    .eq("course_id", courseId)
    .maybeSingle();
  if (!assignment) notFound();
  const rows = await loadSubmissionOverview(courseId, assignmentId);
  const submitted = rows.filter((r) => r.submission).length;
  const toMark = rows.filter((r) => r.submission?.status === "submitted").length;
  const maxPoints = Number(assignment.max_points);

  return (
    <main className="container max-w-4xl space-y-10 py-10">
      <div className="space-y-1">
        <Link href={`/learn/${course.id}/manage/assignments`} className="text-sm text-muted-foreground hover:underline">
          ← Assignments
        </Link>
        <h1 className="font-display text-3xl font-bold">{assignment.title as string}</h1>
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
          <Link href={`/learn/${course.id}/assignments/${assignmentId}`} className="hover:underline">
            View as a student →
          </Link>
          <Link href={`/learn/${course.id}/manage/assignments/${assignmentId}/peer-review`} className="hover:underline">
            Peer review →
          </Link>
        </div>
      </div>

      <section className="space-y-4" aria-labelledby="subs-heading">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="subs-heading" className="font-semibold">
              Submissions
            </h2>
            <p className="text-sm text-muted-foreground">
              {submitted} of {rows.length} students submitted{toMark ? ` · ${toMark} to mark` : ""}
            </p>
          </div>
        </div>
        {rows.length ? (
          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full min-w-[620px] text-sm">
              <thead className="border-b bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-3">Student</th>
                  <th scope="col" className="px-4 py-3">Submitted</th>
                  <th scope="col" className="px-4 py-3">Mark</th>
                  <th scope="col" className="px-4 py-3"><span className="sr-only">Open</span></th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((r) => (
                  <tr key={r.studentId}>
                    <td className="px-4 py-3">
                      <div className="font-medium">{r.name}</div>
                      {r.matric ? <div className="text-xs text-muted-foreground">{r.matric}</div> : null}
                    </td>
                    <td className="px-4 py-3">
                      {r.submission ? (
                        <>
                          {whenFormat.format(new Date(r.submission.submittedAt))}
                          {r.submission.isLate ? <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">Late</span> : null}
                          <div className="text-xs text-muted-foreground">{r.submission.fileCount} file{r.submission.fileCount === 1 ? "" : "s"}</div>
                        </>
                      ) : (
                        <span className="text-muted-foreground">Not submitted</span>
                      )}
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      {r.submission?.score !== null && r.submission?.score !== undefined ? (
                        `${r.submission.score} / ${maxPoints}`
                      ) : r.submission ? (
                        <span className="font-medium text-primary">To mark</span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {r.submission ? (
                        <Link href={`/learn/${course.id}/manage/assignments/${assignmentId}/submissions/${r.submission.id}`} className="font-medium text-primary hover:underline">
                          {r.submission.status === "graded" ? "Review" : "Mark"} →
                        </Link>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No students are enrolled yet.</p>
        )}
      </section>

      <section className="space-y-3 rounded-xl border bg-card p-5">
        <h2 className="font-semibold">Settings</h2>
        <AssignmentSettingsForm
          courseId={course.id}
          assignmentId={assignmentId}
          values={{
            title: assignment.title as string,
            instructions: (assignment.instructions as string | null) ?? "",
            maxPoints: String(maxPoints),
            dueAt: toLagosInput(assignment.due_at as string | null),
            allowLate: assignment.allow_late as boolean,
            maxFiles: String(assignment.max_files),
            isPublished: assignment.is_published as boolean,
          }}
        />
      </section>

      <form action={deleteAssignment} className="flex items-center justify-between gap-3 rounded-xl border border-destructive/30 p-4">
        <input type="hidden" name="courseId" value={course.id} />
        <input type="hidden" name="assignmentId" value={assignmentId} />
        <p className="text-sm text-muted-foreground">Deleting removes the assignment and every student&apos;s files and marks.</p>
        <ConfirmButton message="Delete this assignment, all submitted files and marks? This can't be undone." className="rounded-md border border-destructive px-3 py-1.5 text-sm text-destructive hover:bg-destructive/10">
          Delete
        </ConfirmButton>
      </form>
    </main>
  );
}
