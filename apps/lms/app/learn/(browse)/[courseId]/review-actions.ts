"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { createClient } from "@/lib/supabase/server";

// A student's own course review. Runs as the student: the database checks
// they're enrolled, fills in who wrote it, and keeps the staff reply theirs.

export type ReviewState = { ok: boolean; message: string | null; saved?: number };

const uuid = z.string().uuid();

function refresh(courseId: string) {
  revalidatePath(`/learn/${courseId}`);
  revalidatePath(`/learn/${courseId}/manage/reviews`);
}

export async function saveReview(_prev: ReviewState, formData: FormData): Promise<ReviewState> {
  const parsed = z
    .object({
      courseId: uuid,
      reviewId: z.union([uuid, z.literal("")]),
      rating: z.coerce.number().int().min(1, "Choose a star rating.").max(5, "Choose a star rating."),
      body: z.string().trim().max(2000, "Keep your review under 2,000 characters."),
    })
    .safeParse({
      courseId: formData.get("courseId"),
      reviewId: formData.get("reviewId") ?? "",
      rating: formData.get("rating") ?? 0,
      body: formData.get("body") ?? "",
    });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check your review." };
  const d = parsed.data;
  const supabase = await createClient();
  const table = supabase.schema("lms").from("course_reviews");
  const values = { rating: d.rating, body: d.body || null };
  const { data, error } = d.reviewId
    ? await table.update(values).eq("id", d.reviewId).select("id")
    : await table.insert({ ...values, course_id: d.courseId }).select("id");
  if (error || !data?.length) {
    return {
      ok: false,
      message: error?.message.includes("enrolled") ? "Only students enrolled in this course can review it." : "Couldn't save your review. Try again.",
    };
  }
  refresh(d.courseId);
  return { ok: true, message: null, saved: Date.now() };
}

export async function deleteReview(formData: FormData) {
  const parsed = z.object({ courseId: uuid, reviewId: uuid }).safeParse({ courseId: formData.get("courseId"), reviewId: formData.get("reviewId") });
  if (!parsed.success) return;
  const supabase = await createClient();
  await supabase.schema("lms").from("course_reviews").delete().eq("id", parsed.data.reviewId);
  refresh(parsed.data.courseId);
}
