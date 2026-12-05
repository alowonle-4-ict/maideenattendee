import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { loadCourse } from "@/lib/courses";

import { MarkComplete } from "./mark-complete";
import { VideoPlayer } from "./video-player";

type Params = { params: Promise<{ courseId: string; lessonId: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { courseId, lessonId } = await params;
  const { lessons } = await loadCourse(courseId);
  return { title: lessons.find((l) => l.id === lessonId)?.title ?? "Lesson" };
}

export default async function LessonPage({ params }: Params) {
  const { courseId, lessonId } = await params;
  const { course, canManage, settings, sections, lessons, progress } = await loadCourse(courseId);

  // RLS already hides unpublished or locked lessons from students; this also
  // keeps students out while the whole course is still a draft.
  if (!canManage && !settings?.is_published) notFound();

  // Order lessons the way the course page lists them: by section, then position.
  const ordered = sections.flatMap((s) => lessons.filter((l) => l.section_id === s.id));
  const index = ordered.findIndex((l) => l.id === lessonId);
  if (index === -1) notFound();

  const lesson = ordered[index];
  const previous = ordered[index - 1];
  const next = ordered[index + 1];
  const mine = progress.get(lesson.id);
  const section = sections.find((s) => s.id === lesson.section_id);

  return (
    <main className="container max-w-4xl space-y-6 py-8">
      <nav className="flex items-center justify-between gap-4 text-sm">
        <Link href={`/learn/${course.id}`} className="text-muted-foreground hover:underline">
          ← {course.code} · {course.title}
        </Link>
        <span className="text-muted-foreground">
          Lesson {index + 1} of {ordered.length}
        </span>
      </nav>

      <header className="space-y-1">
        {section ? <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{section.title}</p> : null}
        <h1 className="font-display text-2xl font-bold">{lesson.title}</h1>
        {canManage && !lesson.is_published ? (
          <p className="text-xs text-warning">Draft: students can't see this lesson yet.</p>
        ) : null}
      </header>

      {lesson.kind === "video" && lesson.youtube_video_id ? (
        <VideoPlayer
          lessonId={lesson.id}
          videoId={lesson.youtube_video_id}
          startAt={mine?.completed_at ? 0 : mine?.last_position_seconds ?? 0}
          initialWatched={mine?.watched_seconds ?? 0}
          initiallyCompleted={Boolean(mine?.completed_at)}
        />
      ) : null}

      {lesson.body ? (
        <article className="whitespace-pre-wrap rounded-xl border bg-card p-6 leading-relaxed">{lesson.body}</article>
      ) : null}

      {lesson.kind !== "video" ? (
        <MarkComplete lessonId={lesson.id} initiallyCompleted={Boolean(mine?.completed_at)} />
      ) : null}

      <nav className="flex items-center justify-between gap-4 border-t pt-6">
        {previous ? (
          <Link href={`/learn/${course.id}/lessons/${previous.id}`} className="text-sm hover:underline">
            ← {previous.title}
          </Link>
        ) : (
          <span />
        )}
        {next ? (
          <Link
            href={`/learn/${course.id}/lessons/${next.id}`}
            className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
          >
            Next: {next.title} →
          </Link>
        ) : (
          <Link href={`/learn/${course.id}`} className="text-sm hover:underline">
            Back to course
          </Link>
        )}
      </nav>
    </main>
  );
}
