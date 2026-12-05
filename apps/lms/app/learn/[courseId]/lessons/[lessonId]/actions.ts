"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { createClient } from "@/lib/supabase/server";
import { COMPLETION_RATIO } from "@/lib/youtube";

const progressSchema = z.object({
  lessonId: z.string().uuid(),
  positionSeconds: z.number().min(0).max(86400),
  watchedSeconds: z.number().min(0).max(86400),
  durationSeconds: z.number().min(0).max(86400).nullable(),
  ended: z.boolean().default(false),
  markComplete: z.boolean().default(false),
});

export type ProgressInput = z.input<typeof progressSchema>;

/**
 * Records the signed-in student's progress on a lesson. RLS only lets a user
 * write their own row, and only for courses they can view. Watched time never
 * goes down, and is capped at the video length.
 */
export async function saveProgress(input: ProgressInput) {
  const parsed = progressSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const };
  const { lessonId, positionSeconds, watchedSeconds, durationSeconds, markComplete } = parsed.data;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false as const };

  const lms = supabase.schema("lms");
  const { data: lesson } = await lms
    .from("lessons")
    .select("id, course_id, institution_id, kind, duration_seconds")
    .eq("id", lessonId)
    .maybeSingle();
  if (!lesson) return { ok: false as const };

  // Learn the video length the first time a course manager plays it.
  const duration = lesson.duration_seconds ?? (durationSeconds ? Math.round(durationSeconds) : null);
  if (!lesson.duration_seconds && duration) {
    const { data: canManage } = await lms.rpc("can_manage_course", { p_course_id: lesson.course_id });
    if (canManage) await lms.from("lessons").update({ duration_seconds: duration }).eq("id", lessonId);
  }

  const { data: existing } = await lms
    .from("lesson_progress")
    .select("watched_seconds, completed_at")
    .eq("lesson_id", lessonId)
    .eq("student_id", user.id)
    .maybeSingle();

  const cap = duration ?? 86400;
  const watched = Math.min(cap, Math.max(existing?.watched_seconds ?? 0, Math.round(watchedSeconds)));
  // Videos complete on watched time, not on reaching the end (skipping to the
  // end doesn't count). Reading lessons complete when the student says so.
  const complete =
    Boolean(existing?.completed_at) ||
    (lesson.kind === "video"
      ? Boolean(duration && watched >= duration * COMPLETION_RATIO)
      : markComplete);

  const { error } = await lms.from("lesson_progress").upsert(
    {
      student_id: user.id,
      lesson_id: lessonId,
      course_id: lesson.course_id,
      institution_id: lesson.institution_id,
      watched_seconds: watched,
      last_position_seconds: Math.round(positionSeconds),
      completed_at: existing?.completed_at ?? (complete ? new Date().toISOString() : null),
    },
    { onConflict: "student_id,lesson_id" }
  );
  if (error) return { ok: false as const };

  const newlyCompleted = complete && !existing?.completed_at;
  if (newlyCompleted) revalidatePath(`/learn/${lesson.course_id}`);
  return { ok: true as const, completed: complete, newlyCompleted };
}
