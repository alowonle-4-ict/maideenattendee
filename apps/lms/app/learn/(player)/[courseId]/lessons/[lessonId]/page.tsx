import { ChevronLeft, ChevronRight, Trophy } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Curriculum } from "@/components/curriculum";
import { loadCourse } from "@/lib/courses";
import { isHtml, sanitizeLessonHtml } from "@/lib/rich-text";

import { countLessonQuestions, LessonQa } from "./lesson-qa";
import { MarkComplete } from "./mark-complete";
import { VideoPlayer } from "./video-player";

type Params = {
  params: Promise<{ courseId: string; lessonId: string }>;
  searchParams?: Promise<{ tab?: string; qa?: string }>;
};

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { courseId, lessonId } = await params;
  const { lessons } = await loadCourse(courseId);
  return { title: lessons.find((l) => l.id === lessonId)?.title ?? "Lesson" };
}

/** Udemy-style course player: dark top bar, video, overview, content sidebar. */
export default async function LessonPage({ params, searchParams }: Params) {
  const { courseId, lessonId } = await params;
  const { tab, qa } = (await searchParams) ?? {};
  const { supabase, user, course, canManage, settings, sections, lessons, progress } = await loadCourse(courseId);

  // RLS already hides unpublished or locked lessons from students; this also
  // keeps students out while the whole course is still a draft.
  if (!canManage && !settings?.is_published) notFound();

  const ordered = sections.flatMap((s) => lessons.filter((l) => l.section_id === s.id));
  const index = ordered.findIndex((l) => l.id === lessonId);
  if (index === -1) notFound();

  const lesson = ordered[index];
  const previous = ordered[index - 1];
  const next = ordered[index + 1];
  const mine = progress.get(lesson.id);
  const completedIds = new Set(ordered.filter((l) => progress.get(l.id)?.completed_at).map((l) => l.id));
  const showQa = tab === "qa";
  const qaFilter = qa === "unanswered" || qa === "mine" ? qa : "all";
  const questionCount = await countLessonQuestions(supabase, lesson.id);
  const tabClass = (active: boolean) =>
    `-mb-px border-b-2 pb-3 text-sm font-bold ${active ? "border-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`;

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 flex h-14 items-center gap-4 bg-slate-900 px-4 text-white">
        <Link href="/learn" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary text-sm font-bold">
          M
        </Link>
        <span className="hidden h-6 w-px bg-slate-700 sm:block" />
        <Link href={`/learn/${course.id}`} className="min-w-0 flex-1 truncate font-bold hover:text-slate-200">
          {course.title}
        </Link>
        {!canManage ? (
          <span className="flex shrink-0 items-center gap-2 text-sm text-slate-300">
            <Trophy className="h-4 w-4" aria-hidden />
            <span className="hidden sm:inline">Your progress:</span> {completedIds.size} of {ordered.length}
          </span>
        ) : (
          <Link href={`/learn/${course.id}/manage`} className="shrink-0 text-sm text-slate-300 hover:text-white">
            Manage course
          </Link>
        )}
      </header>

      <div className="grid flex-1 lg:grid-cols-[1fr_380px]">
        <main className="min-w-0">
          {lesson.kind === "video" && lesson.youtube_video_id ? (
            <VideoPlayer
              lessonId={lesson.id}
              videoId={lesson.youtube_video_id}
              title={lesson.title}
              startAt={mine?.completed_at ? 0 : mine?.last_position_seconds ?? 0}
              initialWatched={mine?.watched_seconds ?? 0}
              initiallyCompleted={Boolean(mine?.completed_at)}
            />
          ) : null}

          <div className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-6">
            <nav className="flex gap-6 border-b" aria-label="Lesson sections">
              <a href="?" className={tabClass(!showQa)} aria-current={!showQa ? "page" : undefined}>
                Overview
              </a>
              <a href="?tab=qa" className={tabClass(showQa)} aria-current={showQa ? "page" : undefined}>
                Q&amp;A{questionCount ? ` (${questionCount})` : ""}
              </a>
            </nav>
            <div className="space-y-1">
              <p className="text-xs text-muted-foreground">
                Lesson {index + 1} of {ordered.length}
              </p>
              <h1 className="font-display text-2xl font-bold">{lesson.title}</h1>
              {canManage && !lesson.is_published ? (
                <p className="text-xs text-warning">Draft: students can&apos;t see this lesson yet.</p>
              ) : null}
            </div>

            {showQa ? (
              <LessonQa
                supabase={supabase}
                courseId={course.id}
                lessonId={lesson.id}
                userId={user.id}
                canManage={canManage}
                filter={qaFilter}
              />
            ) : null}

            {!showQa && lesson.body ? (
              isHtml(lesson.body) ? (
                // Cleaned again on render, so even rows written before the editor existed are safe.
                <article className="lesson-content" dangerouslySetInnerHTML={{ __html: sanitizeLessonHtml(lesson.body) }} />
              ) : (
                <article className="whitespace-pre-wrap leading-relaxed">{lesson.body}</article>
              )
            ) : null}

            {!showQa && lesson.kind !== "video" ? (
              <MarkComplete lessonId={lesson.id} initiallyCompleted={Boolean(mine?.completed_at)} />
            ) : null}

            <nav className="flex items-center justify-between gap-4 border-t pt-6">
              {previous ? (
                <Link
                  href={`/learn/${course.id}/lessons/${previous.id}`}
                  className="inline-flex items-center gap-1 rounded-md border px-3 py-2 text-sm font-medium hover:bg-muted"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden /> Previous
                </Link>
              ) : (
                <span />
              )}
              {next ? (
                <Link
                  href={`/learn/${course.id}/lessons/${next.id}`}
                  className="inline-flex items-center gap-1 rounded-md bg-primary px-4 py-2 text-sm font-bold text-primary-foreground hover:opacity-90"
                >
                  Next lesson <ChevronRight className="h-4 w-4" aria-hidden />
                </Link>
              ) : (
                <Link href={`/learn/${course.id}`} className="text-sm font-medium hover:underline">
                  Back to course
                </Link>
              )}
            </nav>
          </div>
        </main>

        <aside className="border-t lg:border-l lg:border-t-0">
          <div className="lg:sticky lg:top-14 lg:max-h-[calc(100vh-3.5rem)] lg:overflow-y-auto">
            <h2 className="border-b px-4 py-3 font-bold">Course content</h2>
            <Curriculum
              courseId={course.id}
              sections={sections}
              lessons={lessons}
              completed={completedIds}
              currentLessonId={lesson.id}
              showDrafts={canManage}
              variant="sidebar"
            />
          </div>
        </aside>
      </div>
    </div>
  );
}
