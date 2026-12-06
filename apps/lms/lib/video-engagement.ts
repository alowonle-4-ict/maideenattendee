import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { videoStats, type VideoLesson, type VideoStats, type WatchRow } from "@/lib/video-engagement-calc";

// Loads video engagement for one course. Uses the service role so TAs get
// the same view; callers must check the user manages the course first, and
// every query is limited to this course.

export async function loadVideoEngagement(courseId: string): Promise<{ videos: VideoStats[]; enrolled: number }> {
  const admin = createAdminClient();
  const lms = admin.schema("lms");
  const [{ data: registrations }, { data: lessonRows }, { data: progress }] = await Promise.all([
    admin.from("course_registrations").select("student_id").eq("course_id", courseId).eq("status", "registered"),
    lms
      .from("lessons")
      .select("id, title, position, created_at, duration_seconds, section:sections(title, position, created_at)")
      .eq("course_id", courseId)
      .eq("kind", "video")
      .eq("is_published", true),
    lms
      .from("lesson_progress")
      .select("student_id, lesson_id, watched_seconds, last_position_seconds, completed_at")
      .eq("course_id", courseId),
  ]);

  type Row = {
    id: string;
    title: string;
    position: number;
    created_at: string;
    duration_seconds: number | null;
    section: { title: string; position: number; created_at: string } | null;
  };
  const ordered = ((lessonRows ?? []) as unknown as Row[]).sort(
    (a, b) =>
      (a.section?.position ?? 0) - (b.section?.position ?? 0) ||
      (a.section?.created_at ?? "").localeCompare(b.section?.created_at ?? "") ||
      a.position - b.position ||
      a.created_at.localeCompare(b.created_at)
  );
  const videos: VideoLesson[] = ordered.map((l) => ({
    id: l.id,
    title: l.title,
    section: l.section?.title ?? "",
    durationSeconds: l.duration_seconds,
  }));
  const enrolledIds = (registrations ?? []).map((r) => r.student_id as string);
  return { videos: videoStats(videos, (progress ?? []) as WatchRow[], enrolledIds), enrolled: enrolledIds.length };
}
