import { BookOpen, CheckCircle2, Clock, FileText, Lock, PlayCircle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { CourseThumbnail } from "@/components/course-card";
import { formatTotal } from "@/components/curriculum";
import { SiteHeader } from "@/components/site-header";
import { loadCatalogueCourse } from "@/lib/catalogue";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ courseId: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { courseId } = await params;
  const listed = await loadCatalogueCourse(courseId);
  return listed ? { title: `${listed.course.code} · ${listed.course.title}`, description: listed.course.summary ?? undefined } : {};
}

function lessonLength(kind: string, seconds: number | null) {
  if (kind !== "video" || !seconds) return null;
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/**
 * Public course page (Udemy-style landing page). Anyone can see what the
 * course covers; the lessons themselves open only for enrolled students and
 * course staff, which lms RLS enforces on /learn.
 */
export default async function PublicCoursePage({ params }: Params) {
  const { courseId } = await params;
  const listed = await loadCatalogueCourse(courseId);
  if (!listed) notFound();
  const { course, outline } = listed;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  let access: "guest" | "enrolled" | "staff" | "none" = "guest";
  if (user) {
    const lms = supabase.schema("lms");
    const [{ data: canManage }, { data: canView }] = await Promise.all([
      lms.rpc("can_manage_course", { p_course_id: courseId }),
      lms.rpc("can_view_course", { p_course_id: courseId }),
    ]);
    access = canManage ? "staff" : canView ? "enrolled" : "none";
  }

  const lessonCount = outline.reduce((n, s) => n + s.lessons.length, 0);
  const readings = outline.reduce((n, s) => n + s.lessons.filter((l) => l.kind === "article").length, 0);
  const total = formatTotal(course.totalSeconds);

  return (
    <>
      <SiteHeader />
      <section className="bg-slate-900 text-white">
        <div className="container grid gap-8 py-10 lg:grid-cols-[1fr_340px]">
          <div className="space-y-4">
            <nav className="text-sm text-slate-300">
              <Link href="/" className="hover:underline">
                Courses
              </Link>{" "}
              › <span>{course.institutionName}</span> › <span>{course.code}</span>
            </nav>
            <h1 className="font-display text-3xl font-bold leading-tight sm:text-4xl">{course.title}</h1>
            {course.summary ? <p className="max-w-2xl text-lg text-slate-200">{course.summary}</p> : null}
            <p className="text-sm text-slate-300">
              {course.lecturers.length ? (
                <>
                  Taught by <span className="font-medium text-sky-300">{course.lecturers.join(", ")}</span> ·{" "}
                </>
              ) : null}
              {course.institutionName}
            </p>
            <p className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <BookOpen className="h-4 w-4" aria-hidden /> {lessonCount} lesson{lessonCount === 1 ? "" : "s"}
              </span>
              {course.videoCount ? (
                <span className="inline-flex items-center gap-1.5">
                  <PlayCircle className="h-4 w-4" aria-hidden /> {course.videoCount} video{course.videoCount === 1 ? "" : "s"}
                </span>
              ) : null}
              {total ? (
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-4 w-4" aria-hidden /> {total} total
                </span>
              ) : null}
            </p>
          </div>
        </div>
      </section>

      <main className="container grid gap-10 pb-16 lg:grid-cols-[1fr_340px]">
        <aside className="order-first lg:order-last lg:-mt-48">
          <div className="overflow-hidden rounded-lg border bg-card shadow-lg lg:sticky lg:top-20">
            <CourseThumbnail code={course.code} url={course.thumbnailUrl} />
            <div className="space-y-4 p-5">
              {access === "enrolled" || access === "staff" ? (
                <>
                  <p className="flex items-center gap-2 text-sm font-medium text-success">
                    <CheckCircle2 className="h-4 w-4" aria-hidden />
                    {access === "staff" ? "You teach this course" : "You're enrolled in this course"}
                  </p>
                  <Link
                    href={`/learn/${course.id}`}
                    className="block rounded-md bg-primary px-4 py-3 text-center font-bold text-primary-foreground hover:opacity-90"
                  >
                    Go to course
                  </Link>
                </>
              ) : access === "guest" ? (
                <>
                  <Link
                    href={`/login?next=${encodeURIComponent(`/learn/${course.id}`)}`}
                    className="block rounded-md bg-primary px-4 py-3 text-center font-bold text-primary-foreground hover:opacity-90"
                  >
                    Sign in to start learning
                  </Link>
                  <p className="text-sm text-muted-foreground">
                    Only students enrolled in this course can open its lessons. Sign in with your MaideenAttendee account.
                  </p>
                </>
              ) : (
                <>
                  <p className="flex items-center justify-center gap-2 rounded-md bg-muted px-4 py-3 font-bold text-muted-foreground">
                    <Lock className="h-4 w-4" aria-hidden /> Not enrolled
                  </p>
                  <p className="text-sm text-muted-foreground">
                    You can see what this course covers, but its lessons open only for enrolled students. Students are
                    enrolled through {course.institutionName}&apos;s MaideenAttendee: ask the course lecturer or your
                    institution admin to register you for {course.code}.
                  </p>
                </>
              )}
              <div className="space-y-2 border-t pt-4 text-sm">
                <p className="font-semibold">This course includes:</p>
                <ul className="space-y-1.5 text-muted-foreground">
                  {course.videoCount ? (
                    <li className="flex items-center gap-2">
                      <PlayCircle className="h-4 w-4" aria-hidden /> {total ? `${total} of video` : `${course.videoCount} videos`}
                    </li>
                  ) : null}
                  {readings ? (
                    <li className="flex items-center gap-2">
                      <FileText className="h-4 w-4" aria-hidden /> {readings} reading{readings === 1 ? "" : "s"}
                    </li>
                  ) : null}
                </ul>
              </div>
            </div>
          </div>
        </aside>

        <section className="space-y-4 pt-8">
          <h2 className="font-display text-2xl font-bold">Course content</h2>
          <p className="text-sm text-muted-foreground">
            {outline.length} section{outline.length === 1 ? "" : "s"} · {lessonCount} lesson{lessonCount === 1 ? "" : "s"}
            {total ? ` · ${total} total length` : ""}
          </p>
          <div className="divide-y overflow-hidden rounded-lg border">
            {outline.map((section, i) => (
              <details key={section.id} open={i === 0} className="group">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 bg-muted/60 px-4 py-3 font-semibold">
                  <span>{section.title}</span>
                  <span className="shrink-0 text-xs font-normal text-muted-foreground">
                    {section.lessons.length} lesson{section.lessons.length === 1 ? "" : "s"}
                  </span>
                </summary>
                <ul className="divide-y text-sm">
                  {section.lessons.map((lesson) => (
                    <li key={lesson.id} className="flex items-center gap-3 px-4 py-2.5">
                      {lesson.kind === "video" ? (
                        <PlayCircle className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                      ) : (
                        <FileText className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                      )}
                      <span className="flex-1">{lesson.title}</span>
                      {lessonLength(lesson.kind, lesson.durationSeconds) ? (
                        <span className="text-xs text-muted-foreground">{lessonLength(lesson.kind, lesson.durationSeconds)}</span>
                      ) : null}
                      {access === "guest" || access === "none" ? (
                        <Lock className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-label="Locked" />
                      ) : null}
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </div>
        </section>
      </main>
    </>
  );
}
