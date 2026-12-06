import { Award, Download, FileSpreadsheet, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { loadCourse } from "@/lib/courses";
import { env } from "@/lib/env";
import { loadRoster } from "@/lib/roster";

export const metadata: Metadata = { title: "Students" };

type Params = { params: Promise<{ courseId: string }> };

const when = new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Lagos" });

/** Everyone enrolled in the course with their LMS progress, for lecturers and TAs. */
export default async function CourseStudentsPage({ params }: Params) {
  const { courseId } = await params;
  const { supabase, user, course, canManage } = await loadCourse(courseId);
  if (!canManage) notFound();

  const [roster, { data: lecturerRow }] = await Promise.all([
    loadRoster(courseId),
    supabase.from("course_lecturers").select("course_id").eq("course_id", courseId).eq("lecturer_id", user.id).maybeSingle(),
  ]);
  // Students are enrolled in MaideenAttendee; the LMS reads the same list.
  const importUrl = lecturerRow
    ? `${env.attendeeUrl}/lecturer/courses/${courseId}`
    : `${env.attendeeUrl}/admin/registrations`;

  const total = roster.length;
  const avgProgress = total ? Math.round(roster.reduce((s, r) => s + r.progressPercent, 0) / total) : 0;
  const finished = roster.filter((r) => r.lessonCount > 0 && r.lessonsCompleted >= r.lessonCount).length;
  const notStarted = roster.filter((r) => !r.lastActivity).length;
  const certificates = roster.filter((r) => r.certificateIssued).length;

  return (
    <main className="container max-w-5xl space-y-6 py-10">
      <div className="space-y-1">
        <Link href={`/learn/${course.id}/manage`} className="text-sm text-muted-foreground hover:underline">
          ← Back to manage {course.code}
        </Link>
        <h1 className="font-display text-3xl font-bold">Students</h1>
        <p className="text-muted-foreground">Everyone enrolled in {course.code}, with their progress in this course.</p>
      </div>

      <div className="flex flex-wrap gap-3">
        <a
          href={`/learn/${course.id}/manage/students/export`}
          className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90"
        >
          <Download className="h-4 w-4" aria-hidden /> Export CSV
        </a>
        <a
          href={importUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 rounded-md border px-4 py-2 text-sm font-semibold hover:bg-muted"
        >
          <FileSpreadsheet className="h-4 w-4" aria-hidden /> Import from Excel/CSV
        </a>
      </div>
      <p className="text-xs text-muted-foreground">
        Import opens MaideenAttendee. Students you enrol there appear here automatically, because both apps share
        the same enrolment list.
      </p>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["Enrolled", total],
          ["Average progress", `${avgProgress}%`],
          ["Finished all lessons", finished],
          ["Not started", notStarted],
        ].map(([label, value]) => (
          <div key={label as string} className="rounded-xl border bg-card p-4">
            <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
            <dd className="mt-1 text-2xl font-bold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>

      {total === 0 ? (
        <div className="rounded-xl border border-dashed p-10 text-center">
          <Users className="mx-auto h-8 w-8 text-muted-foreground" aria-hidden />
          <p className="mt-3 font-medium">No students enrolled yet</p>
          <p className="mt-1 text-sm text-muted-foreground">Use Import from Excel/CSV to enrol your class.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="border-b bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-3">Student</th>
                <th scope="col" className="px-4 py-3">Lessons</th>
                <th scope="col" className="px-4 py-3">Quizzes</th>
                <th scope="col" className="px-4 py-3">Last active</th>
                <th scope="col" className="px-4 py-3">Certificate</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {roster.map((r) => (
                <tr key={r.studentId}>
                  <td className="px-4 py-3">
                    <div className="font-medium">{r.name}</div>
                    <div className="text-xs text-muted-foreground">{r.matric ?? r.email}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <div
                        className="h-2 w-24 overflow-hidden rounded-full bg-muted"
                        role="progressbar"
                        aria-valuenow={r.progressPercent}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`${r.name} progress`}
                      >
                        <div className="h-full bg-primary" style={{ width: `${r.progressPercent}%` }} />
                      </div>
                      <span className="tabular-nums text-xs text-muted-foreground">
                        {r.lessonsCompleted}/{r.lessonCount}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3 tabular-nums">
                    {r.quizCount ? (
                      <>
                        {r.quizzesTaken}/{r.quizCount}
                        {r.quizAveragePercent !== null ? (
                          <span className="text-xs text-muted-foreground"> · avg {r.quizAveragePercent}%</span>
                        ) : null}
                      </>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {r.lastActivity ? when.format(new Date(r.lastActivity)) : "Not started"}
                  </td>
                  <td className="px-4 py-3">
                    {r.certificateIssued ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-success/10 px-2 py-0.5 text-xs font-semibold text-success">
                        <Award className="h-3 w-3" aria-hidden /> Issued
                      </span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {certificates ? <p className="text-xs text-muted-foreground">{certificates} certificate(s) issued.</p> : null}
    </main>
  );
}
