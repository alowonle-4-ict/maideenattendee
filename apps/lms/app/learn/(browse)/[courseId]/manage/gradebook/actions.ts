"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { createClient } from "@/lib/supabase/server";

export type FormState = { ok: boolean; message: string | null };

// Grade weights and visibility. Runs as the signed-in user: the
// course_settings policies allow it only for course managers.
export async function saveGradeSettings(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = z
    .object({
      courseId: z.string().uuid(),
      quizWeight: z.coerce.number().int("Use a whole number.").min(0).max(100),
      gradesVisible: z.boolean(),
    })
    .safeParse({
      courseId: formData.get("courseId"),
      quizWeight: formData.get("quizWeight"),
      gradesVisible: formData.get("gradesVisible") === "on",
    });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the weights." };
  const { courseId, quizWeight, gradesVisible } = parsed.data;

  const supabase = await createClient();
  const { data: course } = await supabase.from("courses").select("id, institution_id").eq("id", courseId).maybeSingle();
  if (!course) return { ok: false, message: "Course not found." };
  const { error } = await supabase
    .schema("lms")
    .from("course_settings")
    .upsert(
      {
        course_id: course.id,
        institution_id: course.institution_id,
        quiz_weight: quizWeight,
        assignment_weight: 100 - quizWeight,
        grades_visible: gradesVisible,
      },
      { onConflict: "course_id" }
    );
  if (error) return { ok: false, message: "You don't have permission to change this course." };
  revalidatePath(`/learn/${courseId}/manage/gradebook`);
  revalidatePath(`/learn/${courseId}/grades`);
  return { ok: true, message: "Saved." };
}
