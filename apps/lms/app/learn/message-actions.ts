"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { createClient } from "@/lib/supabase/server";

// Replies in a message conversation, from the student or course staff.
// Runs as the signed-in user: the database sets the author and only lets a
// student reply in their own conversation, and staff in their course's.

export type ReplyState = { ok: boolean; message: string | null; saved?: number };

export async function replyToConversation(_prev: ReplyState, formData: FormData): Promise<ReplyState> {
  const parsed = z
    .object({
      courseId: z.string().uuid(),
      messageId: z.string().uuid(),
      studentId: z.string().uuid(),
      body: z.string().trim().min(1, "Write a reply first.").max(5000, "Keep replies under 5,000 characters."),
    })
    .safeParse({
      courseId: formData.get("courseId"),
      messageId: formData.get("messageId"),
      studentId: formData.get("studentId"),
      body: formData.get("body") ?? "",
    });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check your reply." };
  const d = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase
    .schema("lms")
    .from("message_replies")
    .insert({ message_id: d.messageId, student_id: d.studentId, body: d.body });
  if (error) return { ok: false, message: "Couldn't send your reply. Try again." };
  revalidatePath(`/learn/inbox/${d.messageId}`);
  revalidatePath("/learn/inbox");
  revalidatePath(`/learn/${d.courseId}/manage/messages`, "layout");
  return { ok: true, message: null, saved: Date.now() };
}
