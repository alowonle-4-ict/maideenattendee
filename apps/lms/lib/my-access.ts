import "server-only";

import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Course ids the user is enrolled in and teaches, for "Enrolled" / "Teaching" badges. RLS limits both to their own rows. */
export async function loadMyCourseIds(supabase: Supabase, userId: string) {
  const [{ data: registrations }, { data: teaching }, { data: profile }] = await Promise.all([
    supabase.from("course_registrations").select("course_id").eq("student_id", userId).eq("status", "registered"),
    supabase.from("course_lecturers").select("course_id").eq("lecturer_id", userId),
    supabase.from("profiles").select("institution_id, full_name").eq("id", userId).maybeSingle(),
  ]);
  return {
    enrolled: new Set((registrations ?? []).map((r) => r.course_id as string)),
    teaching: new Set((teaching ?? []).map((r) => r.course_id as string)),
    institutionId: (profile?.institution_id as string | null) ?? null,
    firstName: ((profile?.full_name as string | null) ?? "").split(/\s+/)[0] || null,
  };
}
