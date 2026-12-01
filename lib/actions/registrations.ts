"use server";

import { revalidatePath } from "next/cache";

import type { ActionState } from "@/lib/actions/admin";
import { requireAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/utils";

const MAX_REMOVE = 1000;

/**
 * Removes several students from one course at once. Registrations are marked "dropped",
 * not deleted: past attendance records stay, and re-uploading a student re-registers them.
 * Institution admins can remove from any course in their institution; lecturers only from
 * courses they are assigned to.
 */
export async function removeStudentsFromCourse(
  courseId: string,
  studentIds: string[]
): Promise<ActionState> {
  const ctx = await requireAuth(["institution_admin", "lecturer"]);
  if (!ctx.institutionId) return { ok: false, message: "Your account is not linked to an institution." };
  const institutionId = ctx.institutionId;

  if (!isUuid(courseId)) return { ok: false, message: "Choose a valid course." };
  const ids = Array.from(new Set((Array.isArray(studentIds) ? studentIds : []).filter((id) => typeof id === "string" && isUuid(id))));
  if (ids.length === 0) return { ok: false, message: "Select at least one student to remove." };
  if (ids.length > MAX_REMOVE) return { ok: false, message: `Remove up to ${MAX_REMOVE} students at a time.` };

  const admin = createAdminClient();

  if (ctx.role === "lecturer") {
    // Checked with the lecturer's own session, so another lecturer's course never passes.
    const supabase = await createClient();
    const { data: assignment } = await supabase
      .from("course_lecturers")
      .select("id")
      .eq("course_id", courseId)
      .eq("lecturer_id", ctx.user.id)
      .eq("institution_id", institutionId)
      .maybeSingle();
    if (!assignment) return { ok: false, message: "You can only remove students from courses you teach." };
  }

  const { data: course } = await admin
    .from("courses")
    .select("id, code")
    .eq("id", courseId)
    .eq("institution_id", institutionId)
    .maybeSingle();
  if (!course) return { ok: false, message: "Course not found." };

  const { data: removed, error } = await admin
    .from("course_registrations")
    .update({ status: "dropped" })
    .eq("institution_id", institutionId)
    .eq("course_id", courseId)
    .eq("status", "registered")
    .in("student_id", ids)
    .select("id");

  if (error) return { ok: false, message: error.message };
  const count = removed?.length ?? 0;

  try {
    await admin.from("audit_logs").insert({
      institution_id: institutionId,
      actor_id: ctx.user.id,
      actor_email: ctx.profile?.email ?? ctx.user.email,
      action: "course_students_removed",
      entity_type: "course",
      entity_id: courseId,
      metadata: { course_code: course.code, requested: ids.length, removed: count },
    });
  } catch {
    // Auditing must never block the primary operation.
  }

  revalidatePath(`/lecturer/courses/${courseId}`);
  revalidatePath("/lecturer/students");
  revalidatePath("/admin/registrations");
  revalidatePath("/admin/students");

  return {
    ok: count > 0,
    message:
      count > 0
        ? `Removed ${count} student${count === 1 ? "" : "s"} from ${course.code}. Their past attendance is kept.`
        : "None of the selected students were registered in this course.",
    data: { removed: count },
  };
}
