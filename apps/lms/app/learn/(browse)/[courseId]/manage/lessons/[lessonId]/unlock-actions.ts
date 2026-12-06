"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { createClient } from "@/lib/supabase/server";

// Lesson prerequisites. Runs as the signed-in user: lms RLS lets only course
// staff change lessons, and the database checks the quiz is in the course.

export type UnlockState = { ok: boolean; message: string | null };

export async function saveUnlockRules(_prev: UnlockState, formData: FormData): Promise<UnlockState> {
  const parsed = z
    .object({
      courseId: z.string().uuid(),
      lessonId: z.string().uuid(),
      afterPrevious: z.boolean(),
      quizId: z.union([z.string().uuid(), z.literal("")]),
    })
    .safeParse({
      courseId: formData.get("courseId"),
      lessonId: formData.get("lessonId"),
      afterPrevious: formData.get("afterPrevious") === "on",
      quizId: formData.get("quizId") ?? "",
    });
  if (!parsed.success) return { ok: false, message: "Check the unlock rules." };
  const d = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase
    .schema("lms")
    .from("lessons")
    .update({ unlock_after_previous: d.afterPrevious, unlock_quiz_id: d.quizId || null })
    .eq("id", d.lessonId)
    .eq("course_id", d.courseId)
    .select("id");
  if (error || !data?.length) return { ok: false, message: "Couldn't save. You may not have permission to change this lesson." };
  revalidatePath(`/learn/${d.courseId}`, "layout");
  return { ok: true, message: d.afterPrevious || d.quizId ? "Saved. Students must meet these rules to open this lesson." : "Saved. This lesson is open to everyone who can see the course." };
}
