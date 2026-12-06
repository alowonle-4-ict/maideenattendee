"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { readScores } from "@/lib/peer-review";
import { createClient } from "@/lib/supabase/server";

// A student submits a peer review. It runs as the signed-in user: RLS and
// the database trigger allow only the assigned reviewer, before the review
// deadline, with a 1-5 score for every criterion and a comment.

export type ReviewState = { ok: boolean; message: string | null };

export async function savePeerReview(_prev: ReviewState, formData: FormData): Promise<ReviewState> {
  const parsed = z
    .object({ courseId: z.string().uuid(), assignmentId: z.string().uuid(), reviewId: z.string().uuid(), criteriaCount: z.coerce.number().int().min(1).max(10), comment: z.string().trim().min(1, "Write a comment for your classmate.").max(5000, "Keep the comment under 5,000 characters.") })
    .safeParse({
      courseId: formData.get("courseId"),
      assignmentId: formData.get("assignmentId"),
      reviewId: formData.get("reviewId"),
      criteriaCount: formData.get("criteriaCount"),
      comment: formData.get("comment") ?? "",
    });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check your review." };
  const d = parsed.data;
  const scores = readScores((k) => formData.get(k), d.criteriaCount);
  if (!scores) return { ok: false, message: "Give every criterion a score from 1 to 5." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .schema("lms")
    .from("peer_reviews")
    .update({ scores, comment: d.comment })
    .eq("id", d.reviewId)
    .eq("assignment_id", d.assignmentId)
    .select("id");
  if (error || !data?.length) {
    return {
      ok: false,
      message: error?.message.includes("deadline") ? "The review deadline has passed." : error?.message.includes("criterion") ? "The rubric has changed. Reload the page and try again." : "Couldn't save your review. Try again.",
    };
  }
  revalidatePath(`/learn/${d.courseId}/assignments/${d.assignmentId}`, "layout");
  redirect(`/learn/${d.courseId}/assignments/${d.assignmentId}?reviewed=1`);
}
