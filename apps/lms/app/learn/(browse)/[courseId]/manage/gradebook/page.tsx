import { Download } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { GRADE_RULES, GradeCell, LetterBadge } from "@/components/grade-cell";
import { loadCourse } from "@/lib/courses";
import { loadGradebook } from "@/lib/gradebook";

import { GradeSettingsForm } from "./settings-form";

export const metadata: Metadata = { title: "Gradebook" };

type Params = { params: Promise<{ courseId: string }> };

export default async function GradebookPage({ params }: Params) {
  const { courseId } = await params;
  const { course, canManage } = await loadCourse(courseId);
  if (!canManage) notFound();
  const book = await loadGradebook(courseId);
  const totals = book.students.map((s) => s.grade.total).filter((t): t is number => t !== null);
  const average = totals.length ? Math.round((totals.reduce((a, b) => a + b, 0) / totals.length) * 10) / 10 : null;

  return (
    <main className="container max-w-6xl space-y-8 py-10">
      <div className="space-y-1">
        <Link href={`/learn/${course.id}/manage`} className="text-sm text-muted-foreground hover:underline">
          ← Manage {course.code}
        </Link>
        <h1 className="font-display text-3xl font-bold">Gradebook</h1>
        <p className="text-muted-foreground">
          Scores in % for every published quiz and assignment, and each student&apos;s weighted total.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <section className="space-y-3 rounded-xl border bg-card p-5">
          <h2 className="font-semibold">Settings</h2>
          <GradeSettingsForm courseId={course.id} quizWeight={book.weights.quiz} gradesVisible={book.gradesVisible} />
        </section>
        <section className="space-y-2 rounded-xl border bg-muted/30 p-5 text-sm">
          <h2 className="font-semibold">How totals are worked out</h2>
          <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
            {GRADE_RULES.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </section>
      </div>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            {book.students.length} student{book.students.length === 1 ? "" : "s"} · {book.items.length} graded item
            {book.items.length === 1 ? "" : "s"}
            {average !== null ? ` · class average ${average}%` : ""}
          </p>
          <a
            href={`/learn/${course.id}/manage/gradebook/export`}
            className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90"
          >
            <Download className="h-4 w-4" aria-hidden /> Export CSV
          </a>
        </div>

        {book.students.length === 0 ? (
          <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">No students enrolled yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/50 text-left text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="sticky left-0 z-10 bg-muted px-4 py-3 font-semibold uppercase tracking-wide">Student</th>
                  {book.items.map((i) => (
                    <th key={i.id} scope="col" className="min-w-24 px-3 py-3 font-medium">
                      <span className="block text-[10px] uppercase tracking-wide">{i.kind === "quiz" ? "Quiz" : "Assignment"}</span>
                      <span className="line-clamp-2 text-foreground">{i.title}</span>
                    </th>
                  ))}
                  <th scope="col" className="px-3 py-3 font-semibold">Quizzes<span className="block font-normal">{book.weights.quiz}%</span></th>
                  <th scope="col" className="px-3 py-3 font-semibold">Assignments<span className="block font-normal">{book.weights.assignment}%</span></th>
                  <th scope="col" className="px-3 py-3 font-semibold">Total</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Grade</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {book.students.map((s) => (
                  <tr key={s.id}>
                    <th scope="row" className="sticky left-0 z-10 bg-card px-4 py-3 text-left font-normal">
                      <div className="font-medium">{s.name}</div>
                      {s.matric ? <div className="text-xs text-muted-foreground">{s.matric}</div> : null}
                    </th>
                    {book.items.map((i) => (
                      <td key={i.id} className="px-3 py-3">
                        <GradeCell cell={s.grade.cells[i.id]} />
                      </td>
                    ))}
                    <td className="px-3 py-3 tabular-nums">{s.grade.quizPercent ?? "—"}</td>
                    <td className="px-3 py-3 tabular-nums">{s.grade.assignmentPercent ?? "—"}</td>
                    <td className="px-3 py-3 font-semibold tabular-nums">{s.grade.total ?? "—"}</td>
                    <td className="px-3 py-3"><LetterBadge letter={s.grade.letter} /></td>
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
