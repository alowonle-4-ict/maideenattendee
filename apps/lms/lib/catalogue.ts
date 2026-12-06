import "server-only";

import { cache } from "react";

import { createAdminClient } from "@/lib/supabase/admin";
import { youtubeThumbnail } from "@/lib/youtube";

// The public course catalogue on the homepage and /courses/[id].
//
// Visitors (signed in or not) may see that a course exists: its title, summary,
// institution, lecturers and the titles of its published lessons. Nothing
// else: no lesson videos, text, quizzes or files. Those stay behind lms RLS,
// which only lets enrolled students and course staff in.
//
// Reads use the service role on the server so the lms schema never has to be
// opened to anonymous visitors; every query below selects only the fields
// listed above, and only for courses that are published at an active
// institution that has the LMS switched on.

export type CatalogueCourse = {
  id: string;
  code: string;
  title: string;
  summary: string | null;
  level: string | null;
  institutionId: string;
  institutionName: string;
  lecturers: string[];
  thumbnailUrl: string | null;
  lessonCount: number;
  videoCount: number;
  totalSeconds: number;
};

export type OutlineSection = {
  id: string;
  title: string;
  lessons: { id: string; title: string; kind: string; durationSeconds: number | null }[];
};

type Admin = ReturnType<typeof createAdminClient>;

async function listedCourses(admin: Admin, onlyCourseId?: string): Promise<CatalogueCourse[]> {
  const lms = admin.schema("lms");

  const { data: access } = await lms.from("institution_access").select("institution_id").eq("lms_enabled", true);
  const enabledIds = (access ?? []).map((a) => a.institution_id as string);
  if (!enabledIds.length) return [];

  const { data: institutions } = await admin
    .from("institutions")
    .select("id, name, short_name")
    .in("id", enabledIds)
    .eq("status", "active");
  const institutionName = new Map(
    (institutions ?? []).map((i) => [i.id as string, ((i.short_name as string | null) || (i.name as string)) as string])
  );
  if (!institutionName.size) return [];

  let settingsQuery = lms
    .from("course_settings")
    .select("course_id, institution_id, summary, cover_image_url")
    .eq("is_published", true)
    .in("institution_id", [...institutionName.keys()]);
  if (onlyCourseId) settingsQuery = settingsQuery.eq("course_id", onlyCourseId);
  const { data: settings } = await settingsQuery;
  const courseIds = (settings ?? []).map((s) => s.course_id as string);
  if (!courseIds.length) return [];

  const [{ data: courses }, { data: lessons }, { data: lecturerLinks }] = await Promise.all([
    admin.from("courses").select("id, code, title, description, level").in("id", courseIds),
    lms
      .from("lessons")
      .select("course_id, kind, youtube_video_id, duration_seconds, position")
      .in("course_id", courseIds)
      .eq("is_published", true)
      .order("position"),
    admin.from("course_lecturers").select("course_id, lecturer_id, created_at").in("course_id", courseIds).order("created_at"),
  ]);

  const lecturerIds = [...new Set((lecturerLinks ?? []).map((l) => l.lecturer_id as string))];
  const { data: profiles } = lecturerIds.length
    ? await admin.from("profiles").select("id, full_name").in("id", lecturerIds)
    : { data: [] };
  const profileName = new Map((profiles ?? []).map((p) => [p.id as string, p.full_name as string | null]));
  const lecturers = new Map<string, string[]>();
  for (const link of lecturerLinks ?? []) {
    const name = profileName.get(link.lecturer_id as string);
    if (name) lecturers.set(link.course_id as string, [...(lecturers.get(link.course_id as string) ?? []), name]);
  }

  const stats = new Map<string, { count: number; videos: number; seconds: number; firstVideo: string | null }>();
  for (const l of lessons ?? []) {
    const s = stats.get(l.course_id as string) ?? { count: 0, videos: 0, seconds: 0, firstVideo: null };
    s.count += 1;
    if (l.kind === "video") s.videos += 1;
    s.seconds += (l.duration_seconds as number | null) ?? 0;
    s.firstVideo ??= (l.youtube_video_id as string | null) ?? null;
    stats.set(l.course_id as string, s);
  }

  const settingsById = new Map((settings ?? []).map((s) => [s.course_id as string, s]));
  return (courses ?? [])
    .map((c): CatalogueCourse => {
      const s = settingsById.get(c.id as string)!;
      const st = stats.get(c.id as string) ?? { count: 0, videos: 0, seconds: 0, firstVideo: null };
      return {
        id: c.id as string,
        code: c.code as string,
        title: c.title as string,
        summary: ((s.summary as string | null) || (c.description as string | null)) ?? null,
        level: (c.level as string | null) ?? null,
        institutionId: s.institution_id as string,
        institutionName: institutionName.get(s.institution_id as string) ?? "",
        lecturers: lecturers.get(c.id as string) ?? [],
        thumbnailUrl: (s.cover_image_url as string | null) ?? (st.firstVideo ? youtubeThumbnail(st.firstVideo) : null),
        lessonCount: st.count,
        videoCount: st.videos,
        totalSeconds: st.seconds,
      };
    })
    // A published course with no published lessons yet has nothing to show.
    .filter((c) => c.lessonCount > 0)
    .sort((a, b) => a.institutionName.localeCompare(b.institutionName) || a.code.localeCompare(b.code));
}

/** Every course in the catalogue. */
export const loadCatalogue = cache(async (): Promise<CatalogueCourse[]> => listedCourses(createAdminClient()));

/** One catalogue course and the titles of its published lessons, or null if it isn't listed. */
export const loadCatalogueCourse = cache(async (courseId: string) => {
  if (!/^[0-9a-f-]{36}$/i.test(courseId)) return null;
  const admin = createAdminClient();
  const [course] = await listedCourses(admin, courseId);
  if (!course) return null;

  const lms = admin.schema("lms");
  const [{ data: sections }, { data: lessons }] = await Promise.all([
    lms.from("sections").select("id, title, position").eq("course_id", courseId).order("position").order("created_at"),
    lms
      .from("lessons")
      .select("id, section_id, title, kind, duration_seconds, position")
      .eq("course_id", courseId)
      .eq("is_published", true)
      .order("position")
      .order("created_at"),
  ]);
  const outline: OutlineSection[] = (sections ?? [])
    .map((s) => ({
      id: s.id as string,
      title: s.title as string,
      lessons: (lessons ?? [])
        .filter((l) => l.section_id === s.id)
        .map((l) => ({
          id: l.id as string,
          title: l.title as string,
          kind: l.kind as string,
          durationSeconds: l.duration_seconds as number | null,
        })),
    }))
    .filter((s) => s.lessons.length > 0);

  return { course, outline };
});
