"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { z } from "zod";

import { emailMessage } from "@/lib/email";
import { createClient } from "@/lib/supabase/server";

// Sending and deleting staff messages. lms.send_message checks the user
// manages the course and keeps only students registered for it.

export type SendState = { ok: boolean; message: string | null };

export async function sendMessage(_prev: SendState, formData: FormData): Promise<SendState> {
  const parsed = z
    .object({
      courseId: z.string().uuid(),
      subject: z.string().trim().min(1, "Add a subject.").max(200, "Keep the subject under 200 characters."),
      body: z.string().trim().min(1, "Write a message.").max(10000, "Keep the message under 10,000 characters."),
      students: z.array(z.string().uuid()).min(1, "Choose at least one student.").max(2000),
    })
    .safeParse({
      courseId: formData.get("courseId"),
      subject: formData.get("subject") ?? "",
      body: formData.get("body") ?? "",
      students: formData.getAll("students"),
    });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the message." };
  const d = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase
    .schema("lms")
    .rpc("send_message", { p_course_id: d.courseId, p_subject: d.subject, p_body: d.body, p_student_ids: d.students });
  if (error || typeof data !== "string") {
    return { ok: false, message: error?.message.includes("registered") ? "None of those students are registered for this course." : "Couldn't send the message. Try again." };
  }
  const messageId = data;
  after(() => emailMessage(d.courseId, messageId).catch((e) => console.error("message email failed", e)));
  revalidatePath(`/learn/${d.courseId}/manage/messages`);
  redirect(`/learn/${d.courseId}/manage/messages/${data}?sent=1`);
}

export async function deleteMessage(formData: FormData) {
  const parsed = z.object({ courseId: z.string().uuid(), messageId: z.string().uuid() }).safeParse({
    courseId: formData.get("courseId"),
    messageId: formData.get("messageId"),
  });
  if (!parsed.success) return;
  const supabase = await createClient();
  await supabase.schema("lms").from("messages").delete().eq("id", parsed.data.messageId).eq("course_id", parsed.data.courseId);
  revalidatePath(`/learn/${parsed.data.courseId}/manage/messages`);
  redirect(`/learn/${parsed.data.courseId}/manage/messages`);
}
