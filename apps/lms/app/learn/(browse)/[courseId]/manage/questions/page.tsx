import { CheckCircle2, MessageCircle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { loadCourse } from "@/lib/courses";

export const metadata: Metadata = { title: "Student questions" };

type Params = { params: Promise<{ courseId: string }>; searchParams: Promise<{ show?: string }> };

const when = new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Africa/Lagos" });

/** All Q&A questions in a course, unanswered first, for lecturers and TAs. */
export default async function CourseQuestionsPage({ params, searchParams }: Params) {
  const { courseId } = await params;
  const { show } = await searchParams;
  const { supabase, course, canManage, lessons } = await loadCourse(courseId);
  if (!canManage) notFound();
  const showAll = show === "all";

  let query = supabase
    .schema("lms")
    .from("discussion_questions")
    .select("id, lesson_id, title, author_name, is_answered, reply_count, created_at, last_activity_at")
    .eq("course_id", courseId)
    .order("is_answered")
    .order("last_activity_at", { ascending: false })
    .limit(200);
  if (!showAll) query = query.eq("is_answered", false);
  const { data } = await query;
  const questions = data ?? [];
  const lessonTitle = new Map(lessons.map((l) => [l.id, l.title]));

  return (
    <main className="container max-w-3xl space-y-6 py-10">
      <div className="space-y-1">
        <Link href={`/learn/${course.id}/manage`} className="text-sm text-muted-foreground hover:underline">
          ← Back to manage {course.code}
        </Link>
        <h1 className="font-display text-3xl font-bold">Student questions</h1>
        <p className="text-muted-foreground">
          Questions students asked under lessons. Replying as a lecturer marks a question answered.
        </p>
      </div>

      <div className="flex gap-2 text-sm">
        <Link
          href="?"
          className={`rounded-full border px-3 py-1 font-medium ${!showAll ? "border-foreground bg-foreground text-background" : "hover:bg-muted"}`}
        >
          Unanswered
        </Link>
        <Link
          href="?show=all"
          className={`rounded-full border px-3 py-1 font-medium ${showAll ? "border-foreground bg-foreground text-background" : "hover:bg-muted"}`}
        >
          All
        </Link>
      </div>

      {questions.length === 0 ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          {showAll ? "No questions yet." : "No unanswered questions."}
        </p>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {questions.map((q) => (
            <li key={q.id as string}>
              <Link
                href={`/learn/${course.id}/lessons/${q.lesson_id}?tab=qa`}
                className="flex items-start gap-3 p-4 hover:bg-muted/50"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="font-semibold">{q.title as string}</p>
                  <p className="text-xs text-muted-foreground">
                    {q.author_name as string} · {lessonTitle.get(q.lesson_id as string) ?? "Lesson"} ·{" "}
                    {when.format(new Date(q.created_at as string))}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-3 text-xs">
                  {q.is_answered ? <CheckCircle2 className="h-4 w-4 text-success" aria-label="Answered" /> : null}
                  <span className="inline-flex items-center gap-1 text-muted-foreground">
                    <MessageCircle className="h-3.5 w-3.5" aria-hidden /> {q.reply_count as number}
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
