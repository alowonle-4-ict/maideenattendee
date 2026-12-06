"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { createClient } from "@/lib/supabase/server";

// Lesson Q&A. Every write runs as the signed-in user: lms RLS and triggers
// decide who may post, edit, mark answered or delete, and set the author.

export type QaState = { ok: boolean; message: string | null };

const uuid = z.string().uuid();
const lessonPath = (courseId: string, lessonId: string) => `/learn/${courseId}/lessons/${lessonId}`;

export async function askQuestion(_prev: QaState, formData: FormData): Promise<QaState> {
  const parsed = z
    .object({
      courseId: uuid,
      lessonId: uuid,
      title: z.string().trim().min(3, "Give your question a short title (at least 3 characters).").max(200),
      body: z.string().trim().max(5000, "Keep the details under 5,000 characters."),
    })
    .safeParse({
      courseId: formData.get("courseId"),
      lessonId: formData.get("lessonId"),
      title: formData.get("title") ?? "",
      body: formData.get("body") ?? "",
    });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check your question." };

  const supabase = await createClient();
  const { error } = await supabase
    .schema("lms")
    .from("discussion_questions")
    .insert({ lesson_id: parsed.data.lessonId, title: parsed.data.title, body: parsed.data.body });
  if (error) return { ok: false, message: "Couldn't post your question. Only students enrolled in this course can ask." };

  revalidatePath(lessonPath(parsed.data.courseId, parsed.data.lessonId));
  return { ok: true, message: "Question posted." };
}

export async function replyToQuestion(_prev: QaState, formData: FormData): Promise<QaState> {
  const parsed = z
    .object({
      courseId: uuid,
      lessonId: uuid,
      questionId: uuid,
      body: z.string().trim().min(1, "Write a reply first.").max(5000, "Keep replies under 5,000 characters."),
    })
    .safeParse({
      courseId: formData.get("courseId"),
      lessonId: formData.get("lessonId"),
      questionId: formData.get("questionId"),
      body: formData.get("body") ?? "",
    });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check your reply." };

  const supabase = await createClient();
  const { error } = await supabase
    .schema("lms")
    .from("discussion_replies")
    .insert({ question_id: parsed.data.questionId, body: parsed.data.body });
  if (error) return { ok: false, message: "Couldn't post your reply." };

  revalidatePath(lessonPath(parsed.data.courseId, parsed.data.lessonId));
  return { ok: true, message: null };
}

const ref = z.object({ courseId: uuid, lessonId: uuid, id: uuid });
const readRef = (formData: FormData) =>
  ref.safeParse({ courseId: formData.get("courseId"), lessonId: formData.get("lessonId"), id: formData.get("id") });

export async function setAnswered(formData: FormData) {
  const parsed = readRef(formData);
  if (!parsed.success) return;
  const supabase = await createClient();
  await supabase
    .schema("lms")
    .from("discussion_questions")
    .update({ is_answered: formData.get("answered") === "true" })
    .eq("id", parsed.data.id);
  revalidatePath(lessonPath(parsed.data.courseId, parsed.data.lessonId));
}

export async function deleteQuestion(formData: FormData) {
  const parsed = readRef(formData);
  if (!parsed.success) return;
  const supabase = await createClient();
  await supabase.schema("lms").from("discussion_questions").delete().eq("id", parsed.data.id);
  revalidatePath(lessonPath(parsed.data.courseId, parsed.data.lessonId));
}

export async function deleteReply(formData: FormData) {
  const parsed = readRef(formData);
  if (!parsed.success) return;
  const supabase = await createClient();
  await supabase.schema("lms").from("discussion_replies").delete().eq("id", parsed.data.id);
  revalidatePath(lessonPath(parsed.data.courseId, parsed.data.lessonId));
}

// Upvotes and best answers keep the question open after the page reloads.
const backToQuestion = (courseId: string, lessonId: string, questionId: string) =>
  redirect(`${lessonPath(courseId, lessonId)}?tab=qa&open=${questionId}#q-${questionId}`);

export async function toggleVote(formData: FormData) {
  const parsed = readRef(formData);
  const questionId = uuid.safeParse(formData.get("questionId"));
  if (!parsed.success || !questionId.success) return;
  const { courseId, lessonId, id } = parsed.data;
  const supabase = await createClient();
  const votes = supabase.schema("lms").from("discussion_votes");
  if (formData.get("voted") === "true") await votes.delete().eq("reply_id", id);
  else await votes.insert({ reply_id: id });
  revalidatePath(lessonPath(courseId, lessonId));
  backToQuestion(courseId, lessonId, questionId.data);
}

export async function setBestAnswer(formData: FormData) {
  const parsed = readRef(formData);
  const reply = z.union([uuid, z.literal("")]).safeParse(formData.get("replyId") ?? "");
  if (!parsed.success || !reply.success) return;
  const { courseId, lessonId, id } = parsed.data;
  const supabase = await createClient();
  await supabase
    .schema("lms")
    .from("discussion_questions")
    .update({ best_reply_id: reply.data || null })
    .eq("id", id);
  revalidatePath(lessonPath(courseId, lessonId));
  backToQuestion(courseId, lessonId, id);
}
