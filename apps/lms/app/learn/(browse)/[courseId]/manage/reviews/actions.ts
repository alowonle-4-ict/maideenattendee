"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { createClient } from "@/lib/supabase/server";

// Course staff reply to a review. lms.respond_to_review checks the user
// manages the course; the reviewer stays anonymous throughout.

export type ReplyState = { ok: boolean; message: string | null; saved?: number };

export async function replyToReview(_prev: ReplyState, formData: FormData): Promise<ReplyState> {
  const parsed = z
    .object({
      courseId: z.string().uuid(),
      reviewId: z.string().uuid(),
      response: z.string().trim().max(2000, "Keep your reply under 2,000 characters."),
    })
    .safeParse({ courseId: formData.get("courseId"), reviewId: formData.get("reviewId"), response: formData.get("response") ?? "" });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check your reply." };
  const d = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.schema("lms").rpc("respond_to_review", { p_review_id: d.reviewId, p_response: d.response });
  if (error) return { ok: false, message: "Couldn't save your reply. Try again." };
  revalidatePath(`/learn/${d.courseId}/manage/reviews`);
  revalidatePath(`/learn/${d.courseId}`);
  return { ok: true, message: d.response ? "Reply posted." : "Reply removed.", saved: Date.now() };
}
