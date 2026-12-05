import type { Metadata } from "next";
import Link from "next/link";

import { formatDuration, loadCourse } from "@/lib/courses";

type Params = { params: Promise<{ courseId: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { courseId } = await params;
  const { course } = await loadCourse(courseId);
  return { title: `${course.code} · ${course.title}` };
}

export default async function CoursePage({ params }: Params) {
  const { courseId } = await params;
  const { supabase, course, canManage, settings, sections, lessons, progress } = await loadCourse(courseId);
  const published = settings?.is_published ?? false;
  // RLS returns only published quizzes to students, and all of them to managers.
  const { data: quizzes } = await supabase
    .schema("lms")
    .from("assessments")
    .select("id, title, is_published, closes_at")
    .eq("course_id", courseId)
    .order("created_at");

  if (!published && !canManage) {
    return (
      <main className="container max-w-3xl space-y-4 py-10">
        <BackLink />
        <h1 className="font-display text-3xl font-bold">{course.title}</h1>
        <p className="rounded-xl border bg-card p-6 text-muted-foreground">
          This course is not published yet. Your lecturer will publish it when the lessons are ready.
        </p>
      </main>
    );
  }

  const completed = lessons.filter((l) => progress.get(l.id)?.completed_at).length;
  const percent = lessons.length ? Math.round((completed / lessons.length) * 100) : 0;
  const nextLesson = lessons.find((l) => !progress.get(l.id)?.completed_at) ?? lessons[0];

  return (
    <main className="container max-w-3xl space-y-8 py-10">
      <BackLink />

      <header className="space-y-3">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{course.code}</p>
        <h1 className="font-display text-3xl font-bold">{course.title}</h1>
        {settings?.summary || course.description ? (
          <p className="text-muted-foreground">{settings?.summary ?? course.description}</p>
        ) : null}

        <div className="flex flex-wrap items-center gap-3 pt-2">
          {nextLesson ? (
            <Link
              href={`/learn/${course.id}/lessons/${nextLesson.id}`}
              className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
            >
              {completed === 0 ? "Start course" : completed === lessons.length ? "Review course" : "Continue"}
            </Link>
          ) : null}
          {canManage ? (
            <Link
              href={`/learn/${course.id}/manage`}
              className="rounded-lg border px-4 py-2 text-sm font-medium hover:bg-muted"
            >
              Manage course
            </Link>
          ) : null}
          {canManage && !published ? (
            <span className="rounded-full bg-warning/15 px-3 py-1 text-xs font-medium text-warning">
              Draft: students can't see this course yet
            </span>
          ) : null}
        </div>

        {lessons.length > 0 && !canManage ? (
          <div className="space-y-1 pt-2">
            <div className="h-2 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-success" style={{ width: `${percent}%` }} />
            </div>
            <p className="text-xs text-muted-foreground">
              {completed} of {lessons.length} lessons complete ({percent}%)
            </p>
          </div>
        ) : null}
      </header>

      {sections.length === 0 ? (
        <p className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">
          {canManage ? "No lessons yet. Use Manage course to add sections and lessons." : "No lessons yet."}
        </p>
      ) : (
        <ol className="space-y-6">
          {sections.map((section) => {
            const sectionLessons = lessons.filter((l) => l.section_id === section.id);
            return (
              <li key={section.id} className="space-y-2">
                <h2 className="font-semibold">{section.title}</h2>
                {sectionLessons.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No lessons in this section yet.</p>
                ) : (
                  <ul className="divide-y rounded-xl border bg-card">
                    {sectionLessons.map((lesson) => {
                      const done = Boolean(progress.get(lesson.id)?.completed_at);
                      return (
                        <li key={lesson.id}>
                          <Link
                            href={`/learn/${course.id}/lessons/${lesson.id}`}
                            className="flex items-center gap-3 px-4 py-3 hover:bg-muted/60"
                          >
                            <span
                              aria-label={done ? "Completed" : "Not completed"}
                              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[10px] ${
                                done ? "border-success bg-success text-success-foreground" : "border-input"
                              }`}
                            >
                              {done ? "✓" : ""}
                            </span>
                            <span className="flex-1 text-sm">{lesson.title}</span>
                            {!lesson.is_published ? (
                              <span className="text-xs text-warning">Draft</span>
                            ) : null}
                            <span className="text-xs text-muted-foreground">
                              {lesson.kind === "video" ? formatDuration(lesson.duration_seconds) ?? "Video" : "Reading"}
                            </span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            );
          })}
        </ol>
      )}

      {(quizzes ?? []).length > 0 ? (
        <section className="space-y-2">
          <h2 className="font-semibold">Quizzes</h2>
          <ul className="divide-y rounded-xl border bg-card">
            {(quizzes ?? []).map((quiz) => (
              <li key={quiz.id as string}>
                <Link
                  href={`/learn/${course.id}/assessments/${quiz.id}`}
                  className="flex items-center gap-3 px-4 py-3 text-sm hover:bg-muted/60"
                >
                  <span className="flex-1">{quiz.title as string}</span>
                  {!quiz.is_published ? <span className="text-xs text-warning">Draft</span> : null}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </main>
  );
}

function BackLink() {
  return (
    <Link href="/learn" className="text-sm text-muted-foreground hover:underline">
      ← My courses
    </Link>
  );
}
