import "server-only";

import type { createClient } from "@/lib/supabase/server";
import { youtubeThumbnail } from "@/lib/youtube";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type CourseCardData = {
  id: string;
  code: string;
  title: string;
  lecturers: string[];
  thumbnailUrl: string | null;
  lessonCount: number;
  completedCount: number;
};

/**
 * Everything the "My learning" cards need, in a handful of queries. All reads
 * go through the user's own client, so RLS limits them to what they can see.
 */
export async function loadCourseCards(supabase: Supabase, userId: string) {
  const [{ data: registrations }, { data: teaching }] = await Promise.all([
    supabase
      .from("course_registrations")
      .select("course:courses(id, code, title)")
      .eq("student_id", userId)
      .eq("status", "registered"),
    supabase.from("course_lecturers").select("course:courses(id, code, title)").eq("lecturer_id", userId),
  ]);

  type Row = { course: { id: string; code: string; title: string } | null };
  const learning = ((registrations ?? []) as unknown as Row[]).flatMap((r) => (r.course ? [r.course] : []));
  const taught = ((teaching ?? []) as unknown as Row[]).flatMap((r) => (r.course ? [r.course] : []));
  const ids = [...new Set([...learning, ...taught].map((c) => c.id))];
  if (ids.length === 0) return { learning: [], teaching: [] };

  const lms = supabase.schema("lms");
  const [{ data: settings }, { data: lessons }, { data: progress }, { data: lecturerRows }, { data: lockedRows }] = await Promise.all([
    lms.from("course_settings").select("course_id, cover_image_url").in("course_id", ids),
    lms
      .from("lessons")
      .select("id, course_id, youtube_video_id, position")
      .in("course_id", ids)
      .order("position"),
    lms.from("lesson_progress").select("course_id, completed_at").eq("student_id", userId).in("course_id", ids),
    // Students can't read lecturer profiles directly; this LMS function returns names only.
    lms.rpc("course_lecturer_names", { p_course_ids: ids }),
    // Locked lessons are hidden from students but still count towards progress.
    lms.rpc("locked_lessons", { p_course_ids: ids }),
  ]);

  const cover = new Map((settings ?? []).map((s) => [s.course_id as string, s.cover_image_url as string | null]));
  const lessonsByCourse = new Map<string, { youtube_video_id: string | null }[]>();
  for (const l of lessons ?? []) {
    const list = lessonsByCourse.get(l.course_id as string) ?? [];
    list.push({ youtube_video_id: l.youtube_video_id as string | null });
    lessonsByCourse.set(l.course_id as string, list);
  }
  for (const l of (lockedRows ?? []) as { course_id: string }[]) {
    const list = lessonsByCourse.get(l.course_id) ?? [];
    list.push({ youtube_video_id: null });
    lessonsByCourse.set(l.course_id, list);
  }
  const completed = new Map<string, number>();
  for (const p of progress ?? []) {
    if (p.completed_at) completed.set(p.course_id as string, (completed.get(p.course_id as string) ?? 0) + 1);
  }
  const lecturers = new Map<string, string[]>();
  for (const row of (lecturerRows ?? []) as { course_id: string; full_name: string | null }[]) {
    if (!row.full_name) continue;
    lecturers.set(row.course_id, [...(lecturers.get(row.course_id) ?? []), row.full_name]);
  }

  const toCard = (c: { id: string; code: string; title: string }): CourseCardData => {
    const courseLessons = lessonsByCourse.get(c.id) ?? [];
    const firstVideo = courseLessons.find((l) => l.youtube_video_id)?.youtube_video_id;
    return {
      ...c,
      lecturers: lecturers.get(c.id) ?? [],
      thumbnailUrl: cover.get(c.id) ?? (firstVideo ? youtubeThumbnail(firstVideo) : null),
      lessonCount: courseLessons.length,
      completedCount: completed.get(c.id) ?? 0,
    };
  };

  return { learning: learning.map(toCard), teaching: taught.map(toCard) };
}
