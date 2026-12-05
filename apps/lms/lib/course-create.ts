import "server-only";

import { z } from "zod";

import { getLmsAccess } from "@/lib/access";
import { createAdminClient } from "@/lib/supabase/admin";
import type { createClient } from "@/lib/supabase/server";

// "New course" from the LMS. Courses live in MaideenAttendee's
// public.courses, so this follows MaideenAttendee's own rules exactly:
//   - institution admins create courses for their institution, within the
//     plan's course limit, and the creation is written to the audit log
//     (same as attendee's saveCourse);
//   - individual lecturers (personal workspace) create courses for
//     themselves and are assigned automatically (same as
//     createLecturerCourse);
//   - lecturers at an institution can't create courses.
// The LMS must also be switched on for the institution.

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type CreatorMode = "admin" | "individual_lecturer";

export async function courseCreatorMode(supabase: Supabase, userId: string) {
  const access = await getLmsAccess(supabase, userId);
  if (!access.enabled || !access.institutionId) return null;
  if (access.role === "institution_admin") return { mode: "admin" as const, institutionId: access.institutionId };
  if (access.role === "lecturer") {
    const { data } = await createAdminClient()
      .from("institutions")
      .select("is_personal_workspace")
      .eq("id", access.institutionId)
      .maybeSingle();
    if (data?.is_personal_workspace) return { mode: "individual_lecturer" as const, institutionId: access.institutionId };
  }
  return null;
}

/** Lecturers an admin can assign to a new course. */
export async function institutionLecturers(institutionId: string) {
  const admin = createAdminClient();
  const { data: roles } = await admin
    .from("user_roles")
    .select("user_id")
    .eq("institution_id", institutionId)
    .eq("role", "lecturer");
  const ids = (roles ?? []).map((r) => r.user_id as string);
  if (!ids.length) return [];
  const { data: profiles } = await admin
    .from("profiles")
    .select("id, full_name, staff_number, is_active")
    .in("id", ids)
    .eq("is_active", true)
    .order("full_name");
  return (profiles ?? []).map((p) => ({
    id: p.id as string,
    name: p.full_name as string,
    staffNumber: (p.staff_number as string | null) ?? null,
  }));
}

// Same limits as MaideenAttendee's course form.
export const newCourseSchema = z.object({
  code: z.string().trim().min(2, "Enter a course code").max(20),
  title: z.string().trim().min(2, "Enter the course title").max(200),
  credit_units: z.coerce.number().int().min(1).max(12),
  level: z.string().trim().max(20).optional(),
  description: z.string().trim().max(2000).optional(),
  lecturer_id: z.string().uuid().optional(),
});
export type NewCourse = z.infer<typeof newCourseSchema>;

/** The plan's course limit, as MaideenAttendee enforces it for admins. */
async function courseCapacity(institutionId: string) {
  const admin = createAdminClient();
  const [{ data: subscription }, { data: settings }] = await Promise.all([
    admin
      .from("subscriptions")
      .select("status, plan:subscription_plans(max_courses, name)")
      .eq("institution_id", institutionId)
      .in("status", ["trialing", "active", "past_due"])
      .maybeSingle(),
    admin.from("institution_settings").select("max_courses_override").eq("institution_id", institutionId).maybeSingle(),
  ]);
  const plan = subscription?.plan as unknown as { max_courses: number; name: string } | null;
  const limit = (settings?.max_courses_override as number | null) ?? plan?.max_courses ?? null;
  if (limit == null) return { allowed: true as const };
  const { count } = await admin
    .from("courses")
    .select("*", { count: "exact", head: true })
    .eq("institution_id", institutionId);
  if ((count ?? 0) >= limit) {
    return {
      allowed: false as const,
      message: `Course limit reached (${limit} on ${plan?.name ?? "your plan"}). Upgrade the plan in MaideenAttendee to add more.`,
    };
  }
  return { allowed: true as const };
}

type CreateResult = { ok: true; courseId: string } | { ok: false; message: string };

export async function createCourse(supabase: Supabase, userId: string, input: NewCourse): Promise<CreateResult> {
  const creator = await courseCreatorMode(supabase, userId);
  if (!creator) return { ok: false, message: "You can't create courses here. Ask your institution's administrator." };
  const admin = createAdminClient();

  const row = {
    institution_id: creator.institutionId,
    code: input.code.toUpperCase(),
    title: input.title,
    credit_units: input.credit_units,
    level: input.level || null,
    description: input.description || null,
  };

  let courseId: string;
  if (creator.mode === "admin") {
    const capacity = await courseCapacity(creator.institutionId);
    if (!capacity.allowed) return { ok: false, message: capacity.message };
    // Admins insert with their own client, so attendee's RLS applies as usual.
    const { data, error } = await supabase.from("courses").insert(row).select("id").single();
    if (error || !data) {
      return { ok: false, message: error?.code === "23505" ? `A course with code ${row.code} already exists.` : "Couldn't create the course." };
    }
    courseId = data.id as string;

    if (input.lecturer_id) {
      const lecturers = await institutionLecturers(creator.institutionId);
      if (lecturers.some((l) => l.id === input.lecturer_id)) {
        await supabase
          .from("course_lecturers")
          .insert({ institution_id: creator.institutionId, course_id: courseId, lecturer_id: input.lecturer_id });
      }
    }

    // Same audit entry MaideenAttendee writes; never blocks the creation.
    try {
      const { data: profile } = await admin.from("profiles").select("email").eq("id", userId).maybeSingle();
      await admin.from("audit_logs").insert({
        institution_id: creator.institutionId,
        actor_id: userId,
        actor_email: profile?.email ?? null,
        action: "course_created",
        entity_type: "course",
        entity_id: courseId,
        metadata: { source: "lms" },
      });
    } catch {
      /* auditing must not block */
    }
  } else {
    const { data, error } = await admin.from("courses").insert(row).select("id").single();
    if (error || !data) {
      return { ok: false, message: error?.code === "23505" ? `You already have a course with code ${row.code}.` : "Couldn't create the course." };
    }
    courseId = data.id as string;
    const { error: assignError } = await admin
      .from("course_lecturers")
      .insert({ institution_id: creator.institutionId, course_id: courseId, lecturer_id: userId });
    if (assignError) {
      await admin.from("courses").delete().eq("id", courseId);
      return { ok: false, message: "Couldn't create the course." };
    }
  }

  return { ok: true, courseId };
}
