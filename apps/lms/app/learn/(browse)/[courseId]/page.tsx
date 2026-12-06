import { Award, Clock, FileText, FileUp, ListChecks, MessagesSquare, PlayCircle, Video } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { ANNOUNCEMENT_COLUMNS, AnnouncementCard, type Announcement } from "@/components/announcement-card";
import { BadgeList } from "@/components/badge-list";
import { CourseThumbnail } from "@/components/course-card";
import { SearchBox } from "@/components/search-box";
import { StarRating } from "@/components/star-rating";
import { DueSoonPanel } from "@/components/due-soon-panel";
import { Curriculum, formatTotal } from "@/components/curriculum";
import { loadCourseBadges } from "@/lib/badges-server";
import { loadCourse } from "@/lib/courses";
import { loadDueSoon } from "@/lib/due-soon";
import { certificateStatus } from "@/lib/certificates";
import { liveState, type LiveProvider } from "@/lib/live-utils";
import { ratingsLabel, summarizeRating, type RatingRow } from "@/lib/reviews";
import { youtubeThumbnail } from "@/lib/youtube";

import { ReviewCard, type MyReview } from "./review-card";

type Params = { params: Promise<{ courseId: string }>; searchParams: Promise<{ notice?: string; certificate_error?: string }> };

const liveWhen = new Intl.DateTimeFormat("en-NG", {
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Africa/Lagos",
});

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { courseId } = await params;
  const { course } = await loadCourse(courseId);
  return { title: `${course.code} · ${course.title}` };
}

export default async function CoursePage({ params, searchParams }: Params) {
  const { courseId } = await params;
  const { notice, certificate_error: certificateError } = await searchParams;
  const loaded = await loadCourse(courseId);
  const { supabase, user, course, canManage, settings, sections, lessons, progress } = loaded;
  const published = settings?.is_published ?? false;

  const [{ data: quizzes }, { data: lecturerRows }, { data: cover }, { data: liveRows }] = await Promise.all([
    // RLS returns only published quizzes to students, and all of them to managers.
    supabase.schema("lms").from("assessments").select("id, title, is_published").eq("course_id", courseId).order("created_at"),
    supabase.schema("lms").rpc("course_lecturer_names", { p_course_ids: [courseId] }),
    supabase.schema("lms").from("course_settings").select("cover_image_url").eq("course_id", courseId).maybeSingle(),
    supabase
      .schema("lms")
      .from("live_sessions")
      .select("id, title, provider, starts_at, duration_minutes, recording_youtube_id")
      .eq("course_id", courseId)
      .order("starts_at"),
  ]);
  // RLS returns only published assignments to students; their own submissions only.
  const [{ data: assignmentRows }, { data: mySubmissions }, { data: announcementRows, count: announcementCount }, { count: threadCount }] = await Promise.all([
    supabase.schema("lms").from("assignments").select("id, title, due_at, is_published").eq("course_id", courseId).order("due_at", { ascending: true, nullsFirst: false }),
    supabase.schema("lms").from("assignment_submissions").select("assignment_id, status, score").eq("course_id", courseId).eq("student_id", user.id),
    // Pinned first, then the newest; the full list is on the announcements page.
    supabase
      .schema("lms")
      .from("announcements")
      .select(ANNOUNCEMENT_COLUMNS, { count: "exact" })
      .eq("course_id", courseId)
      .order("is_pinned", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(3),
    supabase.schema("lms").from("forum_threads").select("id", { count: "exact", head: true }).eq("course_id", courseId),
  ]);
  const announcements = (announcementRows ?? []) as Announcement[];
  // Ratings: everyone sees the average; enrolled students rate it themselves (anonymously).
  const [{ data: ratingRows }, { data: myReviewRow }, { data: enrolment }] = await Promise.all([
    supabase.schema("lms").rpc("course_rating", { p_course_id: course.id }),
    supabase.schema("lms").from("course_reviews").select("id, rating, body, response, responded_at").eq("course_id", course.id).eq("student_id", user.id).maybeSingle(),
    supabase.from("course_registrations").select("course_id").eq("course_id", course.id).eq("student_id", user.id).eq("status", "registered").maybeSingle(),
  ]);
  const rating = summarizeRating((ratingRows as RatingRow[] | null)?.[0]);
  const canReview = !canManage && Boolean(enrolment);
  const now = Date.now();
  const due = !canManage && published ? await loadDueSoon(supabase, user.id, [{ id: course.id, code: course.code }], now) : [];
  const mySubmission = new Map((mySubmissions ?? []).map((s) => [s.assignment_id as string, s]));
  // Certificate progress, for students on courses that award one.
  const certificate =
    settings?.certificate_enabled && !canManage ? await certificateStatus(supabase, courseId, user.id) : null;
  // Badges, for enrolled students; newly earned ones are stored (and celebrated) on this visit.
  const badges = !canManage && enrolment && published ? await loadCourseBadges(loaded) : null;
  const freshBadges = badges ? badges.badges.filter((b) => badges.fresh.includes(b.key)) : [];
  const liveClasses = (liveRows ?? []).map((l) => ({
    id: l.id as string,
    title: l.title as string,
    provider: l.provider as LiveProvider,
    startsAt: l.starts_at as string,
    recording: l.recording_youtube_id as string | null,
    state: liveState(l.starts_at as string, l.duration_minutes as number),
  }));
  const currentLive = liveClasses.filter((l) => l.state !== "ended");
  const pastLive = liveClasses.filter((l) => l.state === "ended").reverse();
  const lecturers = ((lecturerRows ?? []) as { full_name: string | null }[])
    .map((r) => r.full_name)
    .filter((n): n is string => Boolean(n));

  // Lessons in the order the curriculum shows them.
  const ordered = sections.flatMap((s) => lessons.filter((l) => l.section_id === s.id));
  const completedIds = new Set(ordered.filter((l) => progress.get(l.id)?.completed_at).map((l) => l.id));
  const percent = ordered.length ? Math.round((completedIds.size / ordered.length) * 100) : 0;
  // The first unfinished lesson the student can open (locked ones explain themselves if that's all that's left).
  const nextLesson = ordered.find((l) => !completedIds.has(l.id) && !l.locked) ?? ordered.find((l) => !completedIds.has(l.id)) ?? ordered[0];
  const totalSeconds = ordered.reduce((sum, l) => sum + (l.duration_seconds ?? 0), 0);
  const videoCount = ordered.filter((l) => l.kind === "video").length;
  const firstVideo = ordered.find((l) => l.youtube_video_id)?.youtube_video_id;
  const thumbnail = (cover?.cover_image_url as string | null) ?? (firstVideo ? youtubeThumbnail(firstVideo) : null);
  const summary = settings?.summary ?? course.description;

  const action = nextLesson
    ? {
        href: `/learn/${course.id}/lessons/${nextLesson.id}`,
        label: completedIds.size === 0 ? "Start course" : completedIds.size === ordered.length ? "Review course" : "Continue learning",
      }
    : null;

  return (
    <>
      {/* Dark hero, as on a Udemy course page */}
      <section className="bg-slate-900 text-white">
        <div className="container grid gap-8 py-10 lg:grid-cols-[1fr_340px]">
          <div className="space-y-4">
            <nav className="text-sm text-slate-300">
              <Link href="/learn" className="hover:underline">
                My learning
              </Link>{" "}
              › <span>{course.code}</span>
            </nav>
            <h1 className="font-display text-3xl font-bold leading-tight sm:text-4xl">{course.title}</h1>
            {summary ? <p className="max-w-2xl text-lg text-slate-200">{summary}</p> : null}
            {lecturers.length ? (
              <p className="text-sm text-slate-300">
                Taught by <span className="font-medium text-sky-300">{lecturers.join(", ")}</span>
              </p>
            ) : null}
            {rating ? (
              <p className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-bold text-amber-300">{rating.average.toFixed(1)}</span>
                <StarRating value={rating.average} />
                {canManage ? (
                  <Link href={`/learn/${course.id}/manage/reviews`} className="text-sky-300 underline-offset-2 hover:underline">
                    ({ratingsLabel(rating.total)})
                  </Link>
                ) : (
                  <span className="text-slate-300">({ratingsLabel(rating.total)})</span>
                )}
              </p>
            ) : null}
            <p className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <PlayCircle className="h-4 w-4" aria-hidden /> {videoCount} video{videoCount === 1 ? "" : "s"}
              </span>
              {formatTotal(totalSeconds) ? (
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-4 w-4" aria-hidden /> {formatTotal(totalSeconds)} total
                </span>
              ) : null}
              {(quizzes ?? []).length ? (
                <span className="inline-flex items-center gap-1.5">
                  <ListChecks className="h-4 w-4" aria-hidden /> {(quizzes ?? []).length} quiz
                  {(quizzes ?? []).length === 1 ? "" : "zes"}
                </span>
              ) : null}
            </p>
            {published || canManage ? <SearchBox courseId={course.id} dark /> : null}
            {canManage && !published ? (
              <p className="inline-block rounded bg-amber-400/15 px-3 py-1 text-sm font-medium text-amber-300">
                Draft: students can&apos;t see this course yet
              </p>
            ) : null}
          </div>
        </div>
      </section>

      <main className="container grid gap-10 pb-16 lg:grid-cols-[1fr_340px]">
        {/* Side card: floats over the hero on large screens, sits under it on phones */}
        <aside className="order-first lg:order-last lg:-mt-48">
          <div className="overflow-hidden rounded-lg border bg-card shadow-lg lg:sticky lg:top-20">
            <CourseThumbnail code={course.code} url={thumbnail} />
            <div className="space-y-4 p-5">
              {!published && !canManage ? (
                <p className="text-sm text-muted-foreground">
                  This course isn&apos;t published yet. Your lecturer will publish it when the lessons are ready.
                </p>
              ) : action ? (
                <Link
                  href={action.href}
                  className="block rounded-md bg-primary px-4 py-3 text-center font-bold text-primary-foreground hover:opacity-90"
                >
                  {action.label}
                </Link>
              ) : (
                <p className="text-sm text-muted-foreground">No lessons yet.</p>
              )}
              {ordered.length > 0 && !canManage ? (
                <div className="space-y-1">
                  <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                    <div className="h-full bg-primary" style={{ width: `${percent}%` }} />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {completedIds.size} of {ordered.length} lessons complete
                  </p>
                </div>
              ) : null}
              {certificate ? (
                <div className="space-y-2 rounded-lg border border-dashed p-3">
                  <p className="flex items-center gap-1.5 text-sm font-bold">
                    <Award className="h-4 w-4 text-warning" aria-hidden /> Certificate of completion
                  </p>
                  {certificate.certificate && !certificate.certificate.revoked_at ? (
                    <a
                      href={`/learn/${course.id}/certificate`}
                      className="block rounded-md bg-success px-3 py-2 text-center text-sm font-bold text-success-foreground hover:opacity-90"
                    >
                      Download certificate
                    </a>
                  ) : certificate.certificate?.revoked_at ? (
                    <p className="text-xs text-destructive">Your certificate for this course was revoked.</p>
                  ) : certificate.progress.eligible ? (
                    <a
                      href={`/learn/${course.id}/certificate`}
                      className="block rounded-md bg-success px-3 py-2 text-center text-sm font-bold text-success-foreground hover:opacity-90"
                    >
                      Get your certificate
                    </a>
                  ) : (
                    <ul className="list-disc space-y-0.5 pl-4 text-xs text-muted-foreground">
                      {certificate.progress.missing.map((m) => (
                        <li key={m}>{m}</li>
                      ))}
                    </ul>
                  )}
                  {certificateError ? <p className="text-xs text-destructive">{certificateError}</p> : null}
                </div>
              ) : null}
              {badges && badges.badges.length ? (
                <div className="space-y-3 rounded-lg border p-3">
                  {freshBadges.length ? (
                    <p role="status" className="rounded-md bg-warning/15 px-3 py-2 text-sm font-semibold">
                      New badge{freshBadges.length === 1 ? "" : "s"}: {freshBadges.map((b) => b.title).join(", ")} 🎉
                    </p>
                  ) : null}
                  <BadgeList badges={badges.badges} />
                </div>
              ) : null}
              {canManage && settings?.certificate_enabled ? (
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Award className="h-3.5 w-3.5" aria-hidden /> Awards a certificate on completion
                </p>
              ) : null}
              {canManage ? (
                <Link
                  href={`/learn/${course.id}/manage`}
                  className="block rounded-md border px-4 py-2.5 text-center text-sm font-bold hover:bg-muted"
                >
                  Manage course
                </Link>
              ) : null}
              <ul className="space-y-1.5 text-sm text-muted-foreground">
                <li className="flex items-center gap-2">
                  <PlayCircle className="h-4 w-4" aria-hidden /> Watch on phone or computer
                </li>
                <li className="flex items-center gap-2">
                  <FileText className="h-4 w-4" aria-hidden /> Progress saved as you learn
                </li>
              </ul>
            </div>
          </div>
        </aside>

        <div className="space-y-10 lg:pt-8">
          <DueSoonPanel items={due} showCourse={false} />

          {(announcements.length > 0 || canManage) && (published || canManage) ? (
            <section className="space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-display text-2xl font-bold">Announcements</h2>
                {canManage ? (
                  <Link href={`/learn/${course.id}/manage/announcements`} className="text-sm font-medium text-primary hover:underline">
                    Post an announcement →
                  </Link>
                ) : null}
              </div>
              {announcements.length === 0 ? (
                <p className="rounded-lg border p-5 text-sm text-muted-foreground">No announcements yet.</p>
              ) : (
                <div className="space-y-3">
                  {announcements.map((a) => (
                    <AnnouncementCard key={a.id} announcement={a} now={now} />
                  ))}
                </div>
              )}
              {(announcementCount ?? 0) > announcements.length ? (
                <Link href={`/learn/${course.id}/announcements`} className="inline-block text-sm font-semibold text-primary hover:underline">
                  See all {announcementCount} announcements →
                </Link>
              ) : null}
            </section>
          ) : null}

          {published || canManage ? (
            <section className="space-y-3">
              <h2 className="font-display text-2xl font-bold">Course content</h2>
              <p className="text-sm text-muted-foreground">
                {sections.length} section{sections.length === 1 ? "" : "s"} • {ordered.length} lecture
                {ordered.length === 1 ? "" : "s"}
                {formatTotal(totalSeconds) ? ` • ${formatTotal(totalSeconds)} total length` : ""}
              </p>
              {sections.length === 0 ? (
                <p className="rounded-lg border p-5 text-sm text-muted-foreground">
                  {canManage ? "No lessons yet. Use Manage course to add sections and lessons." : "No lessons yet."}
                </p>
              ) : (
                <Curriculum
                  courseId={course.id}
                  sections={sections}
                  lessons={lessons}
                  completed={completedIds}
                  showDrafts={canManage}
                  variant="landing"
                />
              )}
            </section>
          ) : null}

          {published || canManage ? (
            <Link
              href={`/learn/${course.id}/forum`}
              className="flex items-center gap-3 rounded-lg border bg-card px-4 py-3 hover:bg-muted/60"
            >
              <MessagesSquare className="h-5 w-5 text-primary" aria-hidden />
              <span className="flex-1">
                <span className="block font-semibold">Course discussions</span>
                <span className="block text-xs text-muted-foreground">
                  {threadCount
                    ? `${threadCount} discussion${threadCount === 1 ? "" : "s"}. Ask the class, share resources, plan study groups.`
                    : "Ask the class, share resources, plan study groups."}
                </span>
              </span>
              <span className="text-sm font-semibold text-primary">Open →</span>
            </Link>
          ) : null}

          {liveClasses.length > 0 && (published || canManage) ? (
            <section className="space-y-3">
              <h2 className="font-display text-2xl font-bold">Live classes</h2>
              {notice === "live_not_open" ? (
                <p role="status" className="rounded-lg bg-muted p-3 text-sm">
                  That class isn&apos;t open yet. You can join from 15 minutes before it starts.
                </p>
              ) : null}
              {currentLive.length > 0 ? (
                <ul className="divide-y overflow-hidden rounded-lg border">
                  {currentLive.map((l) => (
                    <li key={l.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                      <Video className="h-4 w-4 text-muted-foreground" aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium">{l.title}</span>
                        <span className="block text-xs text-muted-foreground">
                          {liveWhen.format(new Date(l.startsAt))} · {l.provider === "zoom" ? "Zoom" : "Google Meet"}
                        </span>
                      </span>
                      {l.state === "joinable" ? (
                        <a
                          href={`/learn/${course.id}/live/${l.id}/join`}
                          target="_blank"
                          rel="noopener"
                          className="rounded-md bg-success px-4 py-2 text-sm font-bold text-success-foreground hover:opacity-90"
                        >
                          Join now
                        </a>
                      ) : (
                        <span className="text-xs text-muted-foreground">Join opens 15 min before</span>
                      )}
                    </li>
                  ))}
                </ul>
              ) : null}
              {pastLive.length > 0 ? (
                <details className="rounded-lg border">
                  <summary className="cursor-pointer px-4 py-3 text-sm font-medium">
                    Past classes ({pastLive.length})
                  </summary>
                  <ul className="divide-y border-t">
                    {pastLive.map((l) => (
                      <li key={l.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                        <span className="flex-1">
                          {l.title}{" "}
                          <span className="text-xs text-muted-foreground">· {liveWhen.format(new Date(l.startsAt))}</span>
                        </span>
                        {l.recording ? (
                          <Link
                            href={`/learn/${course.id}/live/${l.id}/recording`}
                            className="text-xs font-medium text-primary hover:underline"
                          >
                            Watch recording
                          </Link>
                        ) : (
                          <span className="text-xs text-muted-foreground">No recording</span>
                        )}
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </section>
          ) : null}

          {!canManage && published ? (
            <div className="flex flex-wrap gap-x-6 gap-y-2">
              {(assignmentRows ?? []).length > 0 || (quizzes ?? []).length > 0 ? (
                <Link href={`/learn/${course.id}/grades`} className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
                  View my grades →
                </Link>
              ) : null}
              <Link href={`/learn/${course.id}/notes`} className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
                My notes &amp; bookmarks →
              </Link>
            </div>
          ) : null}

          {(assignmentRows ?? []).length > 0 && (published || canManage) ? (
            <section className="space-y-3">
              <h2 className="font-display text-2xl font-bold">Assignments</h2>
              <ul className="divide-y overflow-hidden rounded-lg border">
                {(assignmentRows ?? []).map((a) => {
                  const mine = mySubmission.get(a.id as string);
                  const due = a.due_at ? new Date(a.due_at as string) : null;
                  return (
                    <li key={a.id as string}>
                      <Link href={`/learn/${course.id}/assignments/${a.id}`} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm hover:bg-muted/60">
                        <FileUp className="h-4 w-4 text-muted-foreground" aria-hidden />
                        <span className="flex-1">{a.title as string}</span>
                        {due ? (
                          <span className="text-xs text-muted-foreground">
                            Due {due.toLocaleDateString("en-NG", { day: "numeric", month: "short", timeZone: "Africa/Lagos" })}
                          </span>
                        ) : null}
                        {!a.is_published ? (
                          <span className="text-xs text-warning">Draft</span>
                        ) : mine?.status === "graded" ? (
                          <span className="text-xs font-semibold text-success">Marked: {Number(mine.score)}</span>
                        ) : mine ? (
                          <span className="text-xs text-success">Submitted</span>
                        ) : !canManage ? (
                          <span className="text-xs font-medium text-primary">To do</span>
                        ) : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}

          {(quizzes ?? []).length > 0 && (published || canManage) ? (
            <section className="space-y-3">
              <h2 className="font-display text-2xl font-bold">Quizzes</h2>
              <ul className="divide-y overflow-hidden rounded-lg border">
                {(quizzes ?? []).map((quiz) => (
                  <li key={quiz.id as string}>
                    <Link
                      href={`/learn/${course.id}/assessments/${quiz.id}`}
                      className="flex items-center gap-3 px-4 py-3 text-sm hover:bg-muted/60"
                    >
                      <ListChecks className="h-4 w-4 text-muted-foreground" aria-hidden />
                      <span className="flex-1">{quiz.title as string}</span>
                      {!quiz.is_published ? <span className="text-xs text-warning">Draft</span> : null}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {canReview && published ? <ReviewCard courseId={course.id} review={(myReviewRow as MyReview | null) ?? null} /> : null}
        </div>
      </main>
    </>
  );
}
