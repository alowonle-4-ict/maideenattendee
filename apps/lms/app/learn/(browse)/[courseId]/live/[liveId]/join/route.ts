import { NextResponse, type NextRequest } from "next/server";

import { liveState, parseMeetingUrl } from "@/lib/live-utils";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/**
 * "Join" for a live class: records when a registered student first joined,
 * then redirects to the Zoom / Meet link. The click is what later becomes
 * their attendance record, so it is only recorded inside the join window.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ courseId: string; liveId: string }> }) {
  const { courseId, liveId } = await params;
  const back = new URL(`/learn/${courseId}`, request.url);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL(`/login?next=/learn/${courseId}`, request.url));

  // RLS: only users who can view the course (and whose institution has the LMS on) see it.
  const { data: live } = await supabase
    .schema("lms")
    .from("live_sessions")
    .select("id, institution_id, course_id, join_url, starts_at, duration_minutes")
    .eq("id", liveId)
    .eq("course_id", courseId)
    .maybeSingle();
  if (!live?.join_url) return NextResponse.redirect(back);

  // Re-check the stored link so only Zoom / Meet URLs are ever redirected to.
  const meeting = parseMeetingUrl(live.join_url as string);
  if (!meeting.ok) return NextResponse.redirect(back);

  const state = liveState(live.starts_at as string, live.duration_minutes as number);
  if (state === "upcoming") {
    back.searchParams.set("notice", "live_not_open");
    return NextResponse.redirect(back);
  }

  // Only registered students are recorded; lecturers and TAs just go through.
  const { data: registration } = await supabase
    .from("course_registrations")
    .select("id")
    .eq("course_id", courseId)
    .eq("student_id", user.id)
    .eq("status", "registered")
    .maybeSingle();

  if (registration && state === "joinable") {
    const admin = createAdminClient().schema("lms");
    const now = new Date().toISOString();
    const { data: existing } = await admin
      .from("live_participants")
      .select("id, first_joined_at")
      .eq("live_session_id", liveId)
      .eq("student_id", user.id)
      .maybeSingle();
    if (existing) {
      await admin
        .from("live_participants")
        .update({ first_joined_at: existing.first_joined_at ?? now, last_left_at: null })
        .eq("id", existing.id);
    } else {
      await admin.from("live_participants").insert({
        institution_id: live.institution_id,
        live_session_id: liveId,
        student_id: user.id,
        first_joined_at: now,
      });
    }
  }

  return NextResponse.redirect(meeting.url);
}
