import { AlertTriangle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { WeekBars } from "@/components/week-bars";
import { whenFormat } from "@/lib/assignments";
import { WEEKS, loadCourseAnalytics } from "@/lib/course-analytics";
import { biggestDrop } from "@/lib/course-analytics-calc";
import { loadCourse } from "@/lib/courses";

export const metadata: Metadata = { title: "Course analytics" };

const pct = (n: number | null) => (n === null ? "—" : `${n}%`);

function Meter({ value }: { value: number }) {
  return (
    <span className="block h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
      <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.min(100, value)}%` }} />
    </span>
  );
}

/** Course staff: enrolments and completions over time, lesson drop-off, quiz and assignment results. */
export default async function AnalyticsPage({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  const { course, canManage } = await loadCourse(courseId);
  if (!canManage) notFound();
  const a = await loadCourseAnalytics(course.id);
  const drop = biggestDrop(a.funnel);
  const passRates = a.quizzes.filter((q) => q.passRate !== null);
  const avgPass = passRates.length ? Math.round(passRates.reduce((t, q) => t + q.passRate!, 0) / passRates.length) : null;
  const avgSubmit = a.assignments.length ? Math.round(a.assignments.reduce((t, x) => t + x.submitRate, 0) / a.assignments.length) : null;

  return (
    <main className="container max-w-5xl space-y-8 py-10">
      <div className="space-y-1">
        <Link href={`/learn/${course.id}/manage`} className="text-sm text-muted-foreground hover:underline">
          ← Back to manage {course.code}
        </Link>
        <h1 className="font-display text-3xl font-bold">Course analytics</h1>
        <p className="text-muted-foreground">
          How {course.code} is going across all {a.students} registered student{a.students === 1 ? "" : "s"}. For individual students, see the{" "}
          <Link href={`/learn/${course.id}/manage/progress`} className="text-primary hover:underline">
            progress report
          </Link>
          .
        </p>
      </div>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["Registered students", String(a.students)],
          ["Lessons completed", `${a.averageCompletion}%`],
          ["Average quiz pass rate", pct(avgPass)],
          ["Average assignment submission", pct(avgSubmit)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl border bg-card p-4">
            <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
            <dd className="mt-1 text-2xl font-bold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="space-y-3 rounded-xl border bg-card p-5">
          <h2 className="font-semibold">New registrations per week</h2>
          <WeekBars data={a.enrolments} noun={["registration", "Registrations"]} />
        </section>
        <section className="space-y-3 rounded-xl border bg-card p-5">
          <h2 className="font-semibold">Lessons completed per week</h2>
          <WeekBars data={a.completions} noun={["lesson completed", "Lessons completed"]} />
        </section>
      </div>
      <p className="-mt-4 text-xs text-muted-foreground">Last {WEEKS} weeks, Monday to Sunday, Lagos time. Hover a bar for its count.</p>

      <section className="space-y-3 rounded-xl border bg-card p-5">
        <div className="space-y-1">
          <h2 className="font-semibold">Where students drop off</h2>
          <p className="text-sm text-muted-foreground">Share of registered students who completed each published lesson, in course order.</p>
        </div>
        {drop ? (
          <p className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden />
            <span>
              Biggest drop: {drop.drop} points fewer students finish <strong>{drop.title}</strong> than the lesson before it.
            </span>
          </p>
        ) : null}
        {a.funnel.length === 0 ? (
          <p className="text-sm text-muted-foreground">No published lessons yet.</p>
        ) : (
          <ol className="space-y-2">
            {a.funnel.map((s, i) => (
              <li key={s.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)_3.5rem] items-center gap-3 text-sm">
                <span className="truncate" title={s.section ? `${s.section}: ${s.title}` : s.title}>
                  <span className="text-muted-foreground tabular-nums">{i + 1}.</span> {s.title}
                </span>
                <span className="block h-4 overflow-hidden rounded bg-muted" title={`${s.completed} of ${a.students} students (${s.percent}%)`}>
                  <span className={`block h-full rounded ${drop?.id === s.id ? "bg-warning" : "bg-primary"}`} style={{ width: `${s.percent}%` }} />
                </span>
                <span className="text-right tabular-nums">{s.percent}%</span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">Quizzes</h2>
        {a.quizzes.length === 0 ? (
          <p className="rounded-xl border border-dashed p-5 text-sm text-muted-foreground">No published quizzes.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full min-w-[620px] text-sm">
              <thead className="border-b bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-3">Quiz</th>
                  <th scope="col" className="px-4 py-3">Took it</th>
                  <th scope="col" className="px-4 py-3">Average best score</th>
                  <th scope="col" className="px-4 py-3">Passed</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {a.quizzes.map((q) => (
                  <tr key={q.id}>
                    <td className="px-4 py-3 font-medium">{q.title}</td>
                    <td className="w-40 px-4 py-3">
                      <span className="tabular-nums">
                        {q.attempted} ({q.attemptRate}%)
                      </span>
                      <Meter value={q.attemptRate} />
                    </td>
                    <td className="px-4 py-3 tabular-nums">{pct(q.averagePercent)}</td>
                    <td className="px-4 py-3 tabular-nums">
                      {q.passMark === null ? <span className="text-muted-foreground">No pass mark</span> : `${pct(q.passRate)} (pass mark ${q.passMark}%)`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">Assignments</h2>
        {a.assignments.length === 0 ? (
          <p className="rounded-xl border border-dashed p-5 text-sm text-muted-foreground">No published assignments.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full min-w-[620px] text-sm">
              <thead className="border-b bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-3">Assignment</th>
                  <th scope="col" className="px-4 py-3">Submitted</th>
                  <th scope="col" className="px-4 py-3">On time</th>
                  <th scope="col" className="px-4 py-3">Average mark</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {a.assignments.map((x) => (
                  <tr key={x.id}>
                    <td className="px-4 py-3">
                      <Link href={`/learn/${course.id}/manage/assignments/${x.id}`} className="font-medium hover:underline">
                        {x.title}
                      </Link>
                      <div className="text-xs text-muted-foreground">{x.dueAt ? `Due ${whenFormat.format(new Date(x.dueAt))}` : "No due date"}</div>
                    </td>
                    <td className="w-40 px-4 py-3">
                      <span className="tabular-nums">
                        {x.submitted} ({x.submitRate}%)
                      </span>
                      <Meter value={x.submitRate} />
                    </td>
                    <td className="px-4 py-3 tabular-nums">{pct(x.onTimeRate)}</td>
                    <td className="px-4 py-3 tabular-nums">
                      {pct(x.averagePercent)}
                      {x.marked && x.marked < x.submitted ? <span className="text-xs text-muted-foreground"> ({x.marked} marked)</span> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
