"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { fromLagosInput } from "@/lib/lagos-time";
import { liveEnd, parseMeetingUrl } from "@/lib/live-utils";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { parseYouTubeId } from "@/lib/youtube";

export type FormState = { ok: boolean; message: string | null };

const uuid = z.string().uuid();

function refresh(courseId: string) {
  revalidatePath(`/learn/${courseId}`);
  revalidatePath(`/learn/${courseId}/manage/live`);
}

/** The signed-in user's client plus confirmation they manage the course. */
async function managerContext(courseId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: canManage } = await supabase.schema("lms").rpc("can_manage_course", { p_course_id: courseId });
  if (!canManage) return null;
  return { supabase, user };
}

export async function scheduleLiveClass(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = z
    .object({
      courseId: uuid,
      title: z.string().trim().min(1, "Enter a title.").max(200),
      link: z.string().max(1000),
      startsAt: z.string(),
      duration: z.coerce.number().int().min(5, "At least 5 minutes.").max(600, "At most 10 hours."),
    })
    .safeParse({
      courseId: formData.get("courseId"),
      title: formData.get("title"),
      link: formData.get("link") ?? "",
      startsAt: formData.get("startsAt") ?? "",
      duration: formData.get("duration"),
    });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the details." };
  const { courseId, title, link, duration } = parsed.data;

  const meeting = parseMeetingUrl(link);
  if (!meeting.ok) return { ok: false, message: meeting.message };
  const startsAt = fromLagosInput(parsed.data.startsAt);
  if (!startsAt) return { ok: false, message: "Choose when the class starts." };

  const ctx = await managerContext(courseId);
  if (!ctx) return { ok: false, message: "You don't manage this course." };

  const { data: course } = await ctx.supabase
    .from("courses")
    .select("id, institution_id")
    .eq("id", courseId)
    .maybeSingle();
  if (!course) return { ok: false, message: "Course not found." };

  // The matching MaideenAttendee session is recorded under a lecturer of the
  // course: the scheduler if they're assigned, otherwise the first assigned one.
  const admin = createAdminClient();
  const { data: lecturers } = await admin
    .from("course_lecturers")
    .select("lecturer_id, created_at")
    .eq("course_id", courseId)
    .order("created_at");
  const lecturerIds = (lecturers ?? []).map((l) => l.lecturer_id as string);
  const lecturerId = lecturerIds.includes(ctx.user.id) ? ctx.user.id : lecturerIds[0];
  if (!lecturerId) return { ok: false, message: "Assign a lecturer to this course in MaideenAttendee first." };

  const providerName = meeting.provider === "zoom" ? "Zoom" : "Google Meet";
  const { data: session, error: sessionError } = await admin
    .from("attendance_sessions")
    .insert({
      institution_id: course.institution_id,
      course_id: courseId,
      lecturer_id: lecturerId,
      title: `Live: ${title}`,
      class_date: startsAt.slice(0, 10),
      opens_at: startsAt,
      closes_at: liveEnd(startsAt, duration),
      location: `Online (${providerName})`,
      notes: "Created by Maideen LMS. Attendance is recorded from LMS join clicks.",
      status: "scheduled",
      created_by: ctx.user.id,
    })
    .select("id")
    .single();
  if (sessionError || !session) return { ok: false, message: "Couldn't create the attendance session." };

  const { error } = await ctx.supabase.schema("lms").from("live_sessions").insert({
    institution_id: course.institution_id,
    course_id: courseId,
    provider: meeting.provider,
    title,
    starts_at: startsAt,
    duration_minutes: duration,
    join_url: meeting.url,
    attendance_session_id: session.id,
    created_by: ctx.user.id,
  });
  if (error) {
    await admin.from("attendance_sessions").delete().eq("id", session.id);
    return { ok: false, message: "Couldn't schedule the class." };
  }

  refresh(courseId);
  return { ok: true, message: `Scheduled "${title}". It also appears in MaideenAttendee.` };
}

/**
 * Marks everyone who joined through the LMS as present (or late) in
 * MaideenAttendee, then closes the attendance session. Safe to run again:
 * students already recorded are skipped.
 */
export async function recordLiveAttendance(formData: FormData) {
  const parsed = z
    .object({ courseId: uuid, liveId: uuid })
    .safeParse({ courseId: formData.get("courseId"), liveId: formData.get("liveId") });
  if (!parsed.success) return;
  const ctx = await managerContext(parsed.data.courseId);
  if (!ctx) return;

  const admin = createAdminClient();
  const { data: live } = await admin
    .schema("lms")
    .from("live_sessions")
    .select("id, course_id, attendance_session_id")
    .eq("id", parsed.data.liveId)
    .eq("course_id", parsed.data.courseId)
    .maybeSingle();
  if (!live?.attendance_session_id) return;

  const { data: participants } = await admin
    .schema("lms")
    .from("live_participants")
    .select("student_id")
    .eq("live_session_id", live.id)
    .not("first_joined_at", "is", null);

  for (const p of participants ?? []) {
    await admin.schema("lms").rpc("record_live_attendance", {
      p_live_session_id: live.id,
      p_student_id: p.student_id,
    });
  }

  await admin
    .from("attendance_sessions")
    .update({ status: "closed", closed_at: new Date().toISOString() })
    .eq("id", live.attendance_session_id)
    .neq("status", "cancelled");

  refresh(parsed.data.courseId);
}

export async function saveRecording(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = z
    .object({ courseId: uuid, liveId: uuid, recording: z.string().max(500) })
    .safeParse({
      courseId: formData.get("courseId"),
      liveId: formData.get("liveId"),
      recording: formData.get("recording") ?? "",
    });
  if (!parsed.success) return { ok: false, message: "Check the link." };

  const videoId = parsed.data.recording.trim() ? parseYouTubeId(parsed.data.recording) : null;
  if (parsed.data.recording.trim() && !videoId) return { ok: false, message: "Paste a YouTube video link." };

  const supabase = await createClient();
  const { error } = await supabase
    .schema("lms")
    .from("live_sessions")
    .update({ recording_youtube_id: videoId })
    .eq("id", parsed.data.liveId)
    .eq("course_id", parsed.data.courseId);
  if (error) return { ok: false, message: "Couldn't save the recording." };

  refresh(parsed.data.courseId);
  return { ok: true, message: videoId ? "Recording added." : "Recording removed." };
}
