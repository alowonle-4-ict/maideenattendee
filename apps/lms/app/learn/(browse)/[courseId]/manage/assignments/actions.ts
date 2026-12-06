"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { ASSIGNMENT_BUCKET } from "@/lib/assignment-files";
import { fromLagosInput } from "@/lib/lagos-time";
import { MAX_LESSON_HTML, hasContent, sanitizeLessonHtml } from "@/lib/rich-text";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// Assignment setup and marking for course staff. Writes run as the
// signed-in user, so lms RLS and the triggers in the assignments migration
// decide what's allowed.

export type FormState = { ok: boolean; message: string | null };

const uuid = z.string().uuid();

function refresh(courseId: string, assignmentId?: string) {
  revalidatePath(`/learn/${courseId}`);
  revalidatePath(`/learn/${courseId}/manage/assignments`);
  if (assignmentId) {
    revalidatePath(`/learn/${courseId}/manage/assignments/${assignmentId}`);
    revalidatePath(`/learn/${courseId}/assignments/${assignmentId}`);
  }
}

export async function createAssignment(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = z
    .object({ courseId: uuid, title: z.string().trim().min(1, "Enter a title.").max(200) })
    .safeParse({ courseId: formData.get("courseId"), title: formData.get("title") });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the title." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .schema("lms")
    .from("assignments")
    .insert({ course_id: parsed.data.courseId, title: parsed.data.title })
    .select("id")
    .single();
  if (error || !data) return { ok: false, message: "You don't have permission to add assignments to this course." };
  refresh(parsed.data.courseId);
  redirect(`/learn/${parsed.data.courseId}/manage/assignments/${data.id}`);
}

export async function saveAssignment(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = z
    .object({
      courseId: uuid,
      assignmentId: uuid,
      title: z.string().trim().min(1, "Enter a title.").max(200),
      instructions: z.string().max(MAX_LESSON_HTML, "The instructions are too long."),
      maxPoints: z.coerce.number().min(1, "Marks must be at least 1.").max(1000),
      dueAt: z.string(),
      allowLate: z.boolean(),
      maxFiles: z.coerce.number().int().min(1).max(10),
      isPublished: z.boolean(),
    })
    .safeParse({
      courseId: formData.get("courseId"),
      assignmentId: formData.get("assignmentId"),
      title: formData.get("title"),
      instructions: formData.get("instructions") ?? "",
      maxPoints: formData.get("maxPoints"),
      dueAt: formData.get("dueAt") ?? "",
      allowLate: formData.get("allowLate") === "on",
      maxFiles: formData.get("maxFiles"),
      isPublished: formData.get("isPublished") === "on",
    });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the assignment." };
  const d = parsed.data;
  const dueAt = d.dueAt ? fromLagosInput(d.dueAt) : null;
  if (d.dueAt && !dueAt) return { ok: false, message: "Check the due date." };
  const html = sanitizeLessonHtml(d.instructions);

  const supabase = await createClient();
  const { data, error } = await supabase
    .schema("lms")
    .from("assignments")
    .update({
      title: d.title,
      instructions: hasContent(html) ? html : null,
      max_points: d.maxPoints,
      due_at: dueAt,
      allow_late: d.allowLate,
      max_files: d.maxFiles,
      is_published: d.isPublished,
    })
    .eq("id", d.assignmentId)
    .eq("course_id", d.courseId)
    .select("id");
  if (error || !data?.length) return { ok: false, message: "You don't have permission to change this assignment." };
  refresh(d.courseId, d.assignmentId);
  return { ok: true, message: d.isPublished ? "Saved. Students can see it." : "Saved as a draft." };
}

export async function deleteAssignment(formData: FormData) {
  const parsed = z.object({ courseId: uuid, assignmentId: uuid }).safeParse({
    courseId: formData.get("courseId"),
    assignmentId: formData.get("assignmentId"),
  });
  if (!parsed.success) return;
  const { courseId, assignmentId } = parsed.data;
  const supabase = await createClient();
  const lms = supabase.schema("lms");
  const { data: canManage } = await lms.rpc("can_manage_course", { p_course_id: courseId });
  if (!canManage) return;

  // Remove the students' files from storage before the rows go.
  const { data: files } = await lms
    .from("assignment_files")
    .select("storage_path, submission:assignment_submissions!inner(assignment_id)")
    .eq("submission.assignment_id", assignmentId);
  const paths = (files ?? []).map((f) => f.storage_path as string);
  const { data: deleted } = await lms.from("assignments").delete().eq("id", assignmentId).eq("course_id", courseId).select("id");
  if (deleted?.length && paths.length) await createAdminClient().storage.from(ASSIGNMENT_BUCKET).remove(paths);
  refresh(courseId);
  redirect(`/learn/${courseId}/manage/assignments`);
}

export async function gradeSubmission(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = z
    .object({
      courseId: uuid,
      assignmentId: uuid,
      submissionId: uuid,
      score: z.string().trim(),
      feedback: z.string().trim().max(10000),
    })
    .safeParse({
      courseId: formData.get("courseId"),
      assignmentId: formData.get("assignmentId"),
      submissionId: formData.get("submissionId"),
      score: formData.get("score") ?? "",
      feedback: formData.get("feedback") ?? "",
    });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the mark." };
  const d = parsed.data;
  const score = d.score === "" ? null : Number(d.score);
  if (score !== null && (!Number.isFinite(score) || score < 0)) return { ok: false, message: "Enter a mark of zero or more." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .schema("lms")
    .from("assignment_submissions")
    .update({ score, feedback: d.feedback || null })
    .eq("id", d.submissionId)
    .eq("assignment_id", d.assignmentId)
    .select("id");
  if (error) {
    return { ok: false, message: /more than the assignment/.test(error.message) ? "That's more than the assignment is worth." : "You don't have permission to mark this." };
  }
  if (!data?.length) return { ok: false, message: "Submission not found." };
  refresh(d.courseId, d.assignmentId);
  return { ok: true, message: score === null ? "Mark removed." : "Mark saved. The student can see it now." };
}
