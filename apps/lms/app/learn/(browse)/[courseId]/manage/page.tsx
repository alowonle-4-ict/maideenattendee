import { Lock } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { loadCourse } from "@/lib/courses";
import { ruleSummary } from "@/lib/lesson-locks";
import { youtubeThumbnail } from "@/lib/youtube";

import { deleteLesson, deleteSection, moveLesson, setLessonPublished } from "./actions";
import { ConfirmButton } from "@/components/confirm-button";
import { AddLessonForm, AddSectionForm, CourseSettingsForm } from "./forms";

export const metadata: Metadata = { title: "Manage course" };

type Params = { params: Promise<{ courseId: string }>; searchParams: Promise<{ created?: string }> };

const smallButton = "rounded-md border px-2 py-1 text-xs hover:bg-muted disabled:opacity-40";

export default async function ManageCoursePage({ params, searchParams }: Params) {
  const { courseId } = await params;
  const { created } = await searchParams;
  const { supabase, course, canManage, settings, sections, lessons } = await loadCourse(courseId);
  if (!canManage) notFound();
  const { count: unanswered } = await supabase
    .schema("lms")
    .from("discussion_questions")
    .select("id", { count: "exact", head: true })
    .eq("course_id", courseId)
    .eq("is_answered", false);

  return (
    <main className="container max-w-3xl space-y-10 py-10">
      <div className="space-y-1">
        <Link href={`/learn/${course.id}`} className="text-sm text-muted-foreground hover:underline">
          ← Back to course
        </Link>
        <h1 className="font-display text-3xl font-bold">Manage {course.code}</h1>
        <p className="text-muted-foreground">{course.title}</p>
        <div className="flex flex-wrap gap-x-5 gap-y-1 pt-2 text-sm font-medium text-primary">
          <Link href={`/learn/${course.id}/manage/announcements`} className="hover:underline">
            Announcements →
          </Link>
          <Link href={`/learn/${course.id}/manage/import`} className="hover:underline">
            Import lecture note (PDF or Word) →
          </Link>
          <Link href={`/learn/${course.id}/manage/students`} className="hover:underline">
            Students →
          </Link>
          <Link href={`/learn/${course.id}/manage/progress`} className="hover:underline">
            Progress report →
          </Link>
          <Link href={`/learn/${course.id}/manage/analytics`} className="hover:underline">
            Analytics →
          </Link>
          <Link href={`/learn/${course.id}/manage/engagement`} className="hover:underline">
            Video engagement →
          </Link>
          <Link href={`/learn/${course.id}/manage/messages`} className="hover:underline">
            Messages →
          </Link>
          <Link href={`/learn/${course.id}/manage/assessments`} className="hover:underline">
            Quizzes →
          </Link>
          <Link href={`/learn/${course.id}/manage/gradebook`} className="hover:underline">
            Gradebook →
          </Link>
          <Link href={`/learn/${course.id}/manage/assignments`} className="hover:underline">
            Assignments →
          </Link>
          <Link href={`/learn/${course.id}/manage/live`} className="hover:underline">
            Live classes →
          </Link>
          <Link href={`/learn/${course.id}/forum`} className="hover:underline">
            Discussions →
          </Link>
          <Link href={`/learn/${course.id}/manage/reviews`} className="hover:underline">
            Reviews →
          </Link>
          <Link href={`/learn/${course.id}/manage/questions`} className="hover:underline">
            Student questions{unanswered ? ` (${unanswered} unanswered)` : ""} →
          </Link>
        </div>
      </div>

      {created ? (
        <p role="status" className="rounded-lg bg-success/10 p-3 text-sm text-success">
          Course created. Add a section and lessons below, then tick Published when it&apos;s ready.
        </p>
      ) : null}

      <section className="space-y-3 rounded-xl border bg-card p-5">
        <h2 className="font-semibold">Course settings</h2>
        <CourseSettingsForm
          courseId={course.id}
          summary={settings?.summary ?? ""}
          isPublished={settings?.is_published ?? false}
          certificateEnabled={settings?.certificate_enabled ?? false}
        />
      </section>

      <section className="space-y-6">
        <div className="space-y-1">
          <h2 className="font-semibold">Sections and lessons</h2>
          <p className="text-sm text-muted-foreground">
            New lessons start as drafts. Publish each one when it's ready; students see only published lessons.
          </p>
        </div>

        {sections.map((section) => {
          const sectionLessons = lessons.filter((l) => l.section_id === section.id);
          return (
            <div key={section.id} className="space-y-3 rounded-xl border bg-card p-5">
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-medium">{section.title}</h3>
                {sectionLessons.length === 0 ? (
                  <form action={deleteSection}>
                    <input type="hidden" name="courseId" value={course.id} />
                    <input type="hidden" name="sectionId" value={section.id} />
                    <button type="submit" className={smallButton}>
                      Delete section
                    </button>
                  </form>
                ) : null}
              </div>

              {sectionLessons.length > 0 ? (
                <ul className="divide-y rounded-lg border">
                  {sectionLessons.map((lesson, i) => (
                    <li key={lesson.id} className="flex flex-wrap items-center gap-3 p-3">
                      {lesson.youtube_video_id ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={youtubeThumbnail(lesson.youtube_video_id)}
                          alt=""
                          className="h-10 w-16 rounded object-cover"
                        />
                      ) : (
                        <span className="flex h-10 w-16 items-center justify-center rounded bg-muted text-xs text-muted-foreground">
                          Reading
                        </span>
                      )}
                      <Link
                        href={`/learn/${course.id}/lessons/${lesson.id}`}
                        className="min-w-0 flex-1 truncate text-sm hover:underline"
                      >
                        {lesson.title}
                      </Link>
                      {ruleSummary(lesson) ? (
                        <span title={ruleSummary(lesson) ?? undefined} className="text-muted-foreground">
                          <Lock className="h-3.5 w-3.5" aria-label={ruleSummary(lesson) ?? undefined} />
                        </span>
                      ) : null}
                      <span className={`text-xs ${lesson.is_published ? "text-success" : "text-warning"}`}>
                        {lesson.is_published ? "Published" : "Draft"}
                      </span>
                      <div className="flex gap-1">
                        {(["up", "down"] as const).map((direction) => (
                          <form key={direction} action={moveLesson}>
                            <input type="hidden" name="courseId" value={course.id} />
                            <input type="hidden" name="lessonId" value={lesson.id} />
                            <input type="hidden" name="direction" value={direction} />
                            <button
                              type="submit"
                              aria-label={`Move ${direction}`}
                              disabled={direction === "up" ? i === 0 : i === sectionLessons.length - 1}
                              className={smallButton}
                            >
                              {direction === "up" ? "↑" : "↓"}
                            </button>
                          </form>
                        ))}
                        <Link href={`/learn/${course.id}/manage/lessons/${lesson.id}`} className={smallButton}>
                          Edit
                        </Link>
                        <form action={setLessonPublished}>
                          <input type="hidden" name="courseId" value={course.id} />
                          <input type="hidden" name="lessonId" value={lesson.id} />
                          <input type="hidden" name="publish" value={String(!lesson.is_published)} />
                          <button type="submit" className={smallButton}>
                            {lesson.is_published ? "Unpublish" : "Publish"}
                          </button>
                        </form>
                        <form action={deleteLesson}>
                          <input type="hidden" name="courseId" value={course.id} />
                          <input type="hidden" name="lessonId" value={lesson.id} />
                          <ConfirmButton
                            message={`Delete "${lesson.title}"? Students' progress on this lesson is deleted too. This can't be undone.`}
                            className={`${smallButton} text-destructive`}
                          >
                            Delete
                          </ConfirmButton>
                        </form>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : null}

              <AddLessonForm courseId={course.id} sectionId={section.id} />
            </div>
          );
        })}

        <AddSectionForm courseId={course.id} />
      </section>
    </main>
  );
}
