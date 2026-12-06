import type { Metadata } from "next";
import Link from "next/link";

import { GRADE_RULES, GradeCell, LetterBadge } from "@/components/grade-cell";
import { loadCourse } from "@/lib/courses";
import { loadGradebook } from "@/lib/gradebook";

export const metadata: Metadata = { title: "My grades" };

type Params = { params: Promise<{ courseId: string }> };

/** The signed-in student's own row of the gradebook. */
export default async function MyGradesPage({ params }: Params) {
  const { courseId } = await params;
  const { supabase, user, course, canManage } = await loadCourse(courseId);
  const { data: registration } = await supabase
    .from("course_registrations")
    .select("course_id")
    .eq("course_id", courseId)
    .eq("student_id", user.id)
    .eq("status", "registered")
    .maybeSingle();

  const back = (
    <Link href={`/learn/${course.id}`} className="text-sm text-muted-foreground hover:underline">
      ← {course.code}
    </Link>
  );
  if (!registration) {
    return (
      <main className="container max-w-3xl space-y-4 py-10">
        {back}
        <h1 className="font-display text-3xl font-bold">My grades</h1>
        <p className="text-muted-foreground">
          Grades are for students enrolled in this course.
          {canManage ? (
            <>
              {" "}
              See everyone&apos;s in the{" "}
              <Link href={`/learn/${course.id}/manage/gradebook`} className="font-medium text-primary hover:underline">
                gradebook
              </Link>
              .
            </>
          ) : null}
        </p>
      </main>
    );
  }

  // Only this student's own results are loaded (access checked above).
  const book = await loadGradebook(courseId, user.id);
  const me = book.students[0];

  return (
    <main className="container max-w-3xl space-y-8 py-10">
      <div className="space-y-1">
        {back}
        <h1 className="font-display text-3xl font-bold">My grades</h1>
        <p className="text-muted-foreground">{course.title}</p>
      </div>

      {!book.gradesVisible ? (
        <p className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">
          Your lecturer hasn&apos;t released the gradebook yet. You can still see each quiz score and assignment mark on its own page.
        </p>
      ) : !me ? null : (
        <>
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Summary">
            {[
              ["Total", me.grade.total !== null ? `${me.grade.total}%` : "—"],
              ["Grade", me.grade.letter ?? "—"],
              [`Quizzes (${book.weights.quiz}%)`, me.grade.quizPercent !== null ? `${me.grade.quizPercent}%` : "—"],
              [`Assignments (${book.weights.assignment}%)`, me.grade.assignmentPercent !== null ? `${me.grade.assignmentPercent}%` : "—"],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl border bg-card p-4">
                <p className="text-xs font-medium text-muted-foreground">{label}</p>
                <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
              </div>
            ))}
          </section>

          {book.items.length ? (
            <ul className="divide-y rounded-xl border bg-card">
              {book.items.map((i) => (
                <li key={i.id}>
                  <Link
                    href={i.kind === "quiz" ? `/learn/${course.id}/assessments/${i.id}` : `/learn/${course.id}/assignments/${i.id}`}
                    className="flex items-center gap-3 px-4 py-3 text-sm hover:bg-muted/60"
                  >
                    <span className="w-24 text-xs uppercase tracking-wide text-muted-foreground">{i.kind === "quiz" ? "Quiz" : "Assignment"}</span>
                    <span className="flex-1 font-medium">{i.title}</span>
                    <span className="w-24 text-right">
                      <GradeCell cell={me.grade.cells[i.id]} />
                      {me.grade.cells[i.id]?.state === "marked" ? <span className="text-muted-foreground">%</span> : null}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No quizzes or assignments yet.</p>
          )}
          <div className="flex items-center gap-2 text-sm">
            <span className="text-muted-foreground">Current grade:</span> <LetterBadge letter={me.grade.letter} />
          </div>
          <section className="space-y-2 rounded-xl border bg-muted/30 p-5 text-sm">
            <h2 className="font-semibold">How your total is worked out</h2>
            <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
              <li>Quizzes count {book.weights.quiz}% and assignments {book.weights.assignment}%.</li>
              {GRADE_RULES.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </section>
        </>
      )}
    </main>
  );
}
