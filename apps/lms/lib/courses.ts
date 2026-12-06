import "server-only";

import { redirect } from "next/navigation";
import { cache } from "react";

import { lockInfo, mergeLessons, type LockInfo, type LockedRow } from "@/lib/lesson-locks";
import { createClient } from "@/lib/supabase/server";

export type Course = {
  id: string;
  institution_id: string;
  code: string;
  title: string;
  description: string | null;
};

export type CourseSettings = {
  course_id: string;
  is_published: boolean;
  certificate_enabled: boolean;
  summary: string | null;
};

export type Section = { id: string; title: string; position: number };

export type Lesson = {
  id: string;
  section_id: string;
  kind: "video" | "article" | "quiz" | "assignment" | "coding" | "live";
  title: string;
  position: number;
  youtube_video_id: string | null;
  duration_seconds: number | null;
  body: string | null;
  is_preview: boolean;
  is_published: boolean;
  available_from: string | null;
  created_at: string;
  unlock_after_previous: boolean;
  unlock_quiz_id: string | null;
  /** Set for a student's locked lesson: only its title and outline details are known. */
  locked: LockInfo | null;
};

export type Progress = {
  lesson_id: string;
  watched_seconds: number;
  last_position_seconds: number;
  completed_at: string | null;
};

/**
 * Loads a course for the signed-in user. RLS decides what is visible:
 * students see published, unlocked lessons of courses they are registered
 * for; lecturers, TAs and admins see everything in courses they manage.
 * Students also get their locked lessons (title only, with what unlocks
 * them) so the outline can show a padlock.
 * Cached per request, so the page and its metadata share one set of queries.
 */
export const loadCourse = cache(async function loadCourse(courseId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=/learn/${courseId}`);

  const lms = supabase.schema("lms");
  const [{ data: course }, { data: canManage }, { data: canView }] = await Promise.all([
    supabase.from("courses").select("id, institution_id, code, title, description").eq("id", courseId).maybeSingle(),
    lms.rpc("can_manage_course", { p_course_id: courseId }),
    lms.rpc("can_view_course", { p_course_id: courseId }),
  ]);
  // Not enrolled (or not staff): show the course's public page, which explains how to get access.
  if (!course || !canView) redirect(`/courses/${courseId}`);

  const [{ data: settings }, { data: sections }, { data: lessons }, { data: progress }, { data: lockedRows }] = await Promise.all([
    lms.from("course_settings").select("course_id, is_published, summary, certificate_enabled").eq("course_id", courseId).maybeSingle(),
    lms.from("sections").select("id, title, position").eq("course_id", courseId).order("position").order("created_at"),
    lms
      .from("lessons")
      .select(
        "id, section_id, kind, title, position, youtube_video_id, duration_seconds, body, is_preview, is_published, available_from, created_at, unlock_after_previous, unlock_quiz_id"
      )
      .eq("course_id", courseId)
      .order("position")
      .order("created_at"),
    lms
      .from("lesson_progress")
      .select("lesson_id, watched_seconds, last_position_seconds, completed_at")
      .eq("course_id", courseId)
      .eq("student_id", user.id),
    canManage ? Promise.resolve({ data: [] as LockedRow[] }) : lms.rpc("locked_lessons", { p_course_ids: [courseId] }),
  ]);
  const visible = ((lessons ?? []) as Omit<Lesson, "locked">[]).map((l) => ({ ...l, locked: null }));
  const locked: Lesson[] = ((lockedRows ?? []) as LockedRow[]).map((row) => ({
    id: row.id,
    section_id: row.section_id,
    kind: row.kind as Lesson["kind"],
    title: row.title,
    position: row.position,
    youtube_video_id: null,
    duration_seconds: row.duration_seconds,
    body: null,
    is_preview: false,
    is_published: true,
    available_from: null,
    created_at: row.created_at,
    unlock_after_previous: false,
    unlock_quiz_id: null,
    locked: lockInfo(row),
  }));

  return {
    supabase,
    user,
    course: course as Course,
    canManage: Boolean(canManage),
    settings: (settings as CourseSettings | null) ?? null,
    sections: (sections ?? []) as Section[],
    lessons: mergeLessons<Lesson>(visible, locked),
    progress: new Map(((progress ?? []) as Progress[]).map((p) => [p.lesson_id, p])),
  };
});

export function formatDuration(seconds: number | null) {
  if (!seconds) return null;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}:${String(s).padStart(2, "0")}`;
}
