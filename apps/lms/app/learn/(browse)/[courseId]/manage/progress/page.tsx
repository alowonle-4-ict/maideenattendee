import { AlertTriangle, Download, Mail, TrendingDown } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { BadgeMedal } from "@/components/badge-list";
import { iconFor } from "@/lib/badges";
import { loadCourse } from "@/lib/courses";
import { loadProgressReport } from "@/lib/progress-report";
import { BEHIND_POINTS, INACTIVE_DAYS, NOT_STARTED_GRACE_DAYS } from "@/lib/progress-report-calc";

export const metadata: Metadata = { title: "Progress report" };

type Params = { params: Promise<{ courseId: string }> };

const when = new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Lagos" });

/** Students who need attention, and how far the class has got through the lessons. Course staff only. */
export default async function ProgressReportPage({ params }: Params) {
  const { courseId } = await params;
  const { supabase, course, canManage } = await loadCourse(courseId);
  if (!canManage) notFound();

  const [report, { data: badgeRows }] = await Promise.all([
    loadProgressReport(courseId),
    // Staff read their course's badges (RLS); a badge is recorded when the student next opens the course.
    supabase.schema("lms").from("badges_earned").select("badge_key, title").eq("course_id", courseId),
  ]);
  const byBadge = new Map<string, { key: string; title: string; count: number }>();
  for (const b of badgeRows ?? []) {
    const key = b.badge_key as string;
    const cur = byBadge.get(key) ?? { key, title: b.title as string, count: 0 };
    cur.count += 1;
    byBadge.set(key, cur);
  }
  const badgeCounts = [...byBadge.values()].sort((a, b) => b.count - a.count || a.title.localeCompare(b.title));
  const high = report.attention.filter((a) => a.level === "high").length;
  const total = report.studentCount;

  // The lesson where the most students stop, compared with the one before it.
  let dropAt: string | null = null;
  let biggestDrop = 0;
  report.lessons.forEach((l, i) => {
    if (i === 0) return;
    const drop = report.lessons[i - 1].completed - l.completed;
    if (drop > biggestDrop) {
      biggestDrop = drop;
      dropAt = l.id;
    }
  });

  return (
    <main className="container max-w-5xl space-y-8 py-10">
      <div className="space-y-1">
        <Link href={`/learn/${course.id}/manage`} className="text-sm text-muted-foreground hover:underline">
          ← Back to manage {course.code}
        </Link>
        <h1 className="font-display text-3xl font-bold">Progress report</h1>
        <p className="text-muted-foreground">
          Who in {course.code} needs a nudge, and where in the course students stop. See{" "}
          <Link href={`/learn/${course.id}/manage/students`} className="text-primary hover:underline">
            Students
          </Link>{" "}
          for everyone&apos;s progress and{" "}
          <Link href={`/learn/${course.id}/manage/gradebook`} className="text-primary hover:underline">
            Gradebook
          </Link>{" "}
          for marks.
        </p>
      </div>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["Enrolled", total],
          ["Active in the last 7 days", total ? `${report.activeThisWeek} (${Math.round((report.activeThisWeek / total) * 100)}%)` : 0],
          ["Average lesson progress", `${report.averageProgress}%`],
          ["Need attention", report.attention.length ? `${report.attention.length}${high ? ` (${high} high)` : ""}` : 0],
        ].map(([label, value]) => (
          <div key={label as string} className="rounded-xl border bg-card p-4">
            <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
            <dd className="mt-1 text-2xl font-bold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 font-display text-2xl font-bold">
            <AlertTriangle className="h-5 w-5 text-warning" aria-hidden /> Needs attention
          </h2>
          {report.attention.length ? (
            <div className="flex flex-wrap gap-2">
              <Link
                href={`/learn/${course.id}/manage/messages/new?to=${report.attention.map((a) => a.id).join(",")}`}
                className="inline-flex items-center gap-2 rounded-md border px-4 py-2 text-sm font-semibold hover:bg-muted"
              >
                <Mail className="h-4 w-4" aria-hidden /> Message these students
              </Link>
              <a
                href={`/learn/${course.id}/manage/progress/export`}
                className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90"
              >
                <Download className="h-4 w-4" aria-hidden /> Export CSV
              </a>
            </div>
          ) : null}
        </div>
        {total === 0 ? (
          <p className="rounded-xl border p-5 text-sm text-muted-foreground">No students are enrolled yet.</p>
        ) : report.attention.length === 0 ? (
          <p className="rounded-xl border border-success/30 bg-success/5 p-5 text-sm">Nobody needs attention right now. Everyone is active and keeping up.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Student</th>
                  <th className="px-4 py-2.5 font-medium">Attention</th>
                  <th className="px-4 py-2.5 font-medium">Why</th>
                  <th className="px-4 py-2.5 text-right font-medium">Lessons</th>
                  <th className="px-4 py-2.5 font-medium">Last activity</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {report.attention.map((a) => (
                  <tr key={a.id} className="align-top">
                    <td className="px-4 py-3">
                      <span className="block font-medium">{a.name}</span>
                      <span className="block text-xs text-muted-foreground">{a.matric ?? a.email}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          a.level === "high" ? "bg-destructive/10 text-destructive" : "bg-warning/15 text-warning"
                        }`}
                      >
                        {a.level === "high" ? "High" : "Medium"}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <ul className="space-y-0.5">
                        {a.flags.map((f) => (
                          <li key={f.kind}>{f.text}</li>
                        ))}
                      </ul>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{a.progressPercent}%</td>
                    <td className="px-4 py-3 text-muted-foreground">{a.lastActivity ? when.format(new Date(a.lastActivity)) : "Never"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <details className="rounded-lg border p-4 text-sm">
          <summary className="cursor-pointer font-medium">How students are flagged</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
            <li>Hasn&apos;t started: no lesson, quiz or assignment activity, enrolled more than {NOT_STARTED_GRACE_DAYS} days ago.</li>
            <li>Inactive: nothing done for {INACTIVE_DAYS} days or more.</li>
            <li>Behind on lessons: under 50% of lessons done and {BEHIND_POINTS} or more points behind the class median.</li>
            <li>Missed work: a quiz or assignment past its deadline with nothing submitted.</li>
            <li>Failing: a course total under 40% in the gradebook.</li>
            <li>High attention means hasn&apos;t started, failing, or two or more missed items.</li>
          </ul>
        </details>
      </section>

      {badgeCounts.length ? (
        <section className="space-y-3">
          <h2 className="font-display text-2xl font-bold">Badges earned</h2>
          <p className="text-sm text-muted-foreground">
            How many students hold each badge. A badge is recorded the next time the student opens the course.
          </p>
          <ul className="grid gap-2 sm:grid-cols-2">
            {badgeCounts.map((b) => (
              <li key={b.key} className="flex items-center gap-3 rounded-xl border bg-card px-4 py-2.5">
                <BadgeMedal icon={iconFor(b.key)} earned size="sm" />
                <span className="min-w-0 flex-1 truncate text-sm font-medium" title={b.title}>
                  {b.title}
                </span>
                <span className="text-xs tabular-nums text-muted-foreground">
                  {b.count} student{b.count === 1 ? "" : "s"}
                  {total ? ` (${Math.round((b.count / total) * 100)}%)` : ""}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="space-y-3">
        <h2 className="font-display text-2xl font-bold">Lesson by lesson</h2>
        <p className="text-sm text-muted-foreground">How many enrolled students have completed each published lesson, in course order.</p>
        {report.lessons.length === 0 || total === 0 ? (
          <p className="rounded-xl border p-5 text-sm text-muted-foreground">
            {report.lessons.length === 0 ? "No published lessons yet." : "No students are enrolled yet."}
          </p>
        ) : (
          <ol className="divide-y overflow-hidden rounded-xl border bg-card">
            {report.lessons.map((l, i) => {
              const percent = Math.round((l.completed / total) * 100);
              const newSection = i === 0 || report.lessons[i - 1].section !== l.section;
              return (
                <li key={l.id} className="px-4 py-2.5">
                  {newSection && l.section ? <p className="pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{l.section}</p> : null}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                    <span className="min-w-0 flex-1">{l.title}</span>
                    {l.id === dropAt ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-warning">
                        <TrendingDown className="h-3.5 w-3.5" aria-hidden /> Biggest drop-off ({biggestDrop} fewer)
                      </span>
                    ) : null}
                    <span className="w-28 text-right text-xs tabular-nums text-muted-foreground">
                      {l.completed} of {total} ({percent}%)
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                    <div className="h-full bg-primary" style={{ width: `${percent}%` }} />
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </main>
  );
}
