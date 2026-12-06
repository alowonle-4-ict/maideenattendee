import { CheckCircle2, Shuffle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ConfirmButton } from "@/components/confirm-button";
import { loadSubmissionOverview, whenFormat } from "@/lib/assignments";
import { loadCourse } from "@/lib/courses";
import { toLagosInput } from "@/lib/lagos-time";
import { scoreLabel, summarize } from "@/lib/peer-review";

import { assignReviewers, turnOffPeerReview } from "./actions";
import { PeerSettingsForm } from "./settings-form";

export const metadata: Metadata = { title: "Peer review" };

type Review = { submission_id: string; reviewer_id: string; scores: number[] | null; submitted_at: string | null };

/** Course staff: set up peer review for an assignment, assign reviewers and follow progress. */
export default async function PeerReviewSetupPage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string; assignmentId: string }>;
  searchParams?: Promise<{ assigned?: string; error?: string }>;
}) {
  const { courseId, assignmentId } = await params;
  const sp = (await searchParams) ?? {};
  const { supabase, course, canManage } = await loadCourse(courseId);
  if (!canManage) notFound();
  const lms = supabase.schema("lms");
  const [{ data: assignment }, { data: settings }, { data: reviewData }, rows] = await Promise.all([
    lms.from("assignments").select("title").eq("id", assignmentId).eq("course_id", courseId).maybeSingle(),
    lms.from("peer_review_settings").select("criteria, reviews_per_student, due_at, assigned_at").eq("assignment_id", assignmentId).maybeSingle(),
    lms.from("peer_reviews").select("submission_id, reviewer_id, scores, submitted_at").eq("assignment_id", assignmentId),
    loadSubmissionOverview(courseId, assignmentId),
  ]);
  if (!assignment) notFound();
  const reviews = (reviewData ?? []) as Review[];
  const criteria = (settings?.criteria as string[] | undefined) ?? [];
  const started = reviews.some((r) => r.submitted_at);
  const done = reviews.filter((r) => r.submitted_at).length;
  const submitted = rows.filter((r) => r.submission);
  const base = `/learn/${course.id}/manage/assignments/${assignmentId}`;

  const people = submitted.map((r) => {
    const about = reviews.filter((x) => x.submission_id === r.submission!.id);
    const given = reviews.filter((x) => x.reviewer_id === r.studentId);
    return {
      ...r,
      received: about.filter((x) => x.submitted_at).length,
      receivedOf: about.length,
      given: given.filter((x) => x.submitted_at).length,
      givenOf: given.length,
      summary: summarize(about.map((x) => (x.submitted_at ? x.scores : null)), criteria.length),
    };
  });
  const unassigned = settings?.assigned_at ? submitted.filter((r) => !reviews.some((x) => x.reviewer_id === r.studentId)).length : 0;

  return (
    <main className="container max-w-4xl space-y-8 py-10">
      <div className="space-y-1">
        <Link href={base} className="text-sm text-muted-foreground hover:underline">
          ← {assignment.title as string}
        </Link>
        <h1 className="font-display text-3xl font-bold">Peer review</h1>
        <p className="text-muted-foreground">
          Students anonymously score classmates&apos; work against your criteria and leave comments. Peer scores are for feedback; they don&apos;t change your mark. Reviewers see file names, so ask students to leave their names out of them.
        </p>
      </div>

      {sp.assigned ? (
        <p role="status" className="flex items-center gap-2 rounded-lg border border-success/30 bg-success/5 px-4 py-3 text-sm">
          <CheckCircle2 className="h-4 w-4 text-success" aria-hidden /> Assigned {sp.assigned} review{sp.assigned === "1" ? "" : "s"}. Students see them on the assignment page.
        </p>
      ) : sp.error ? (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {sp.error.slice(0, 200)}
        </p>
      ) : null}

      <section className="space-y-3 rounded-xl border bg-card p-5">
        <h2 className="font-semibold">Settings</h2>
        <PeerSettingsForm
          courseId={course.id}
          assignmentId={assignmentId}
          locked={started}
          values={
            settings
              ? { criteria: criteria.join("\n"), perStudent: settings.reviews_per_student as number, dueAt: toLagosInput(settings.due_at as string | null) }
              : null
          }
        />
      </section>

      {settings ? (
        <>
          <section className="space-y-3 rounded-xl border bg-card p-5">
            <h2 className="font-semibold">Reviewers</h2>
            <p className="text-sm text-muted-foreground">
              {settings.assigned_at
                ? `Assigned ${whenFormat.format(new Date(settings.assigned_at as string))} · ${done} of ${reviews.length} reviews done.`
                : `${submitted.length} student${submitted.length === 1 ? " has" : "s have"} submitted. Each student who submitted reviews ${settings.reviews_per_student} classmate${settings.reviews_per_student === 1 ? "" : "s"}, picked at random, never their own work.`}
              {unassigned ? ` ${unassigned} student${unassigned === 1 ? "" : "s"} submitted after reviewers were assigned.` : ""}
            </p>
            {started ? (
              <p className="text-xs text-muted-foreground">Reviews have started, so reviewers can no longer be reshuffled.</p>
            ) : (
              <form action={assignReviewers}>
                <input type="hidden" name="courseId" value={course.id} />
                <input type="hidden" name="assignmentId" value={assignmentId} />
                {settings.assigned_at ? (
                  <ConfirmButton message="Reshuffle reviewers for everyone who has submitted? Students' current review lists will change." className="inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-semibold hover:bg-muted">
                    <Shuffle className="h-4 w-4" aria-hidden /> Reassign reviewers
                  </ConfirmButton>
                ) : (
                  <button type="submit" disabled={submitted.length < 2} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-bold text-primary-foreground disabled:opacity-60">
                    <Shuffle className="h-4 w-4" aria-hidden /> Assign reviewers
                  </button>
                )}
              </form>
            )}
          </section>

          {settings.assigned_at && people.length ? (
            <section className="space-y-3">
              <h2 className="font-semibold">Progress</h2>
              <div className="overflow-x-auto rounded-xl border bg-card">
                <table className="w-full min-w-[620px] text-sm">
                  <thead className="border-b bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th scope="col" className="px-4 py-3">Student</th>
                      <th scope="col" className="px-4 py-3">Reviews written</th>
                      <th scope="col" className="px-4 py-3">Reviews received</th>
                      <th scope="col" className="px-4 py-3">Peer score</th>
                      <th scope="col" className="px-4 py-3"><span className="sr-only">Open</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {people.map((p) => (
                      <tr key={p.studentId}>
                        <td className="px-4 py-3">
                          <div className="font-medium">{p.name}</div>
                          {p.matric ? <div className="text-xs text-muted-foreground">{p.matric}</div> : null}
                        </td>
                        <td className="px-4 py-3 tabular-nums">{p.givenOf ? `${p.given} of ${p.givenOf}` : <span className="text-muted-foreground">Not assigned</span>}</td>
                        <td className="px-4 py-3 tabular-nums">{p.receivedOf ? `${p.received} of ${p.receivedOf}` : "—"}</td>
                        <td className="px-4 py-3 tabular-nums">{scoreLabel(p.summary.overall)}</td>
                        <td className="px-4 py-3 text-right">
                          <Link href={`${base}/submissions/${p.submission!.id}`} className="font-medium text-primary hover:underline">
                            Open →
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}

          <form action={turnOffPeerReview} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 p-4">
            <input type="hidden" name="courseId" value={course.id} />
            <input type="hidden" name="assignmentId" value={assignmentId} />
            <p className="text-sm text-muted-foreground">Turning peer review off deletes every peer review for this assignment.</p>
            <ConfirmButton message="Turn off peer review and delete all peer reviews for this assignment? This can't be undone." className="rounded-md border border-destructive px-3 py-1.5 text-sm text-destructive hover:bg-destructive/10">
              Turn off
            </ConfirmButton>
          </form>
        </>
      ) : null}
    </main>
  );
}
