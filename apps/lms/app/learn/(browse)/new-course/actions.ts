"use server";

import { redirect } from "next/navigation";

import { createCourse, newCourseSchema } from "@/lib/course-create";
import { createClient } from "@/lib/supabase/server";

export type NewCourseState = { message: string | null };

export async function createCourseAction(_prev: NewCourseState, formData: FormData): Promise<NewCourseState> {
  const parsed = newCourseSchema.safeParse({
    code: formData.get("code"),
    title: formData.get("title"),
    credit_units: formData.get("credit_units") || 3,
    level: formData.get("level") || undefined,
    description: formData.get("description") || undefined,
    lecturer_id: formData.get("lecturer_id") || undefined,
  });
  if (!parsed.success) return { message: parsed.error.issues[0]?.message ?? "Check the form." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { message: "Please sign in again." };

  const result = await createCourse(supabase, user.id, parsed.data);
  if (!result.ok) return { message: result.message };
  // Straight to the course's manage page to add lessons and publish it.
  redirect(`/learn/${result.courseId}/manage?created=1`);
}
