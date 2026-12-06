"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { createClient } from "@/lib/supabase/server";

// Course forum. Every write runs as the signed-in user: lms RLS and the
// triggers in the forum migration decide who may post, pin, lock or delete,
// and set the author.

export type ForumState = { ok: boolean; message: string | null; saved?: number };

const uuid = z.string().uuid();
const forumPath = (courseId: string) => `/learn/${courseId}/forum`;

export async function startThread(_prev: ForumState, formData: FormData): Promise<ForumState> {
  const parsed = z
    .object({
      courseId: uuid,
      title: z.string().trim().min(3, "Give it a title of at least 3 characters.").max(200, "Keep the title under 200 characters."),
      body: z.string().trim().max(10000, "Keep the message under 10,000 characters."),
    })
    .safeParse({ courseId: formData.get("courseId"), title: formData.get("title") ?? "", body: formData.get("body") ?? "" });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check your post." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .schema("lms")
    .from("forum_threads")
    .insert({ course_id: parsed.data.courseId, title: parsed.data.title, body: parsed.data.body })
    .select("id")
    .single();
  if (error || !data) return { ok: false, message: "Couldn't start the discussion. Only people enrolled in this course can post." };

  revalidatePath(forumPath(parsed.data.courseId));
  revalidatePath(`/learn/${parsed.data.courseId}`);
  redirect(`${forumPath(parsed.data.courseId)}/${data.id}`);
}

export async function replyToThread(_prev: ForumState, formData: FormData): Promise<ForumState> {
  const parsed = z
    .object({
      courseId: uuid,
      threadId: uuid,
      body: z.string().trim().min(1, "Write a reply first.").max(5000, "Keep replies under 5,000 characters."),
    })
    .safeParse({ courseId: formData.get("courseId"), threadId: formData.get("threadId"), body: formData.get("body") ?? "" });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check your reply." };

  const supabase = await createClient();
  const { error } = await supabase.schema("lms").from("forum_posts").insert({ thread_id: parsed.data.threadId, body: parsed.data.body });
  if (error) {
    return { ok: false, message: /locked/i.test(error.message) ? "This discussion is locked, so no more replies can be added." : "Couldn't post your reply." };
  }
  revalidatePath(`${forumPath(parsed.data.courseId)}/${parsed.data.threadId}`);
  revalidatePath(forumPath(parsed.data.courseId));
  return { ok: true, message: null, saved: Date.now() };
}

const ref = z.object({ courseId: uuid, threadId: uuid });

/** Pin or lock a thread (course staff; the database checks). */
export async function setThreadFlag(formData: FormData) {
  const parsed = ref
    .extend({ flag: z.enum(["is_pinned", "is_locked"]), value: z.enum(["true", "false"]) })
    .safeParse({
      courseId: formData.get("courseId"),
      threadId: formData.get("threadId"),
      flag: formData.get("flag"),
      value: formData.get("value"),
    });
  if (!parsed.success) return;
  const { courseId, threadId, flag, value } = parsed.data;
  const supabase = await createClient();
  await supabase.schema("lms").from("forum_threads").update({ [flag]: value === "true" }).eq("id", threadId).eq("course_id", courseId);
  revalidatePath(`${forumPath(courseId)}/${threadId}`);
  revalidatePath(forumPath(courseId));
}

export async function deleteThread(formData: FormData) {
  const parsed = ref.safeParse({ courseId: formData.get("courseId"), threadId: formData.get("threadId") });
  if (!parsed.success) return;
  const supabase = await createClient();
  const { data } = await supabase
    .schema("lms")
    .from("forum_threads")
    .delete()
    .eq("id", parsed.data.threadId)
    .eq("course_id", parsed.data.courseId)
    .select("id");
  if (!data?.length) return;
  revalidatePath(forumPath(parsed.data.courseId));
  revalidatePath(`/learn/${parsed.data.courseId}`);
  redirect(forumPath(parsed.data.courseId));
}

export async function deletePost(formData: FormData) {
  const parsed = ref
    .extend({ postId: uuid })
    .safeParse({ courseId: formData.get("courseId"), threadId: formData.get("threadId"), postId: formData.get("postId") });
  if (!parsed.success) return;
  const supabase = await createClient();
  await supabase.schema("lms").from("forum_posts").delete().eq("id", parsed.data.postId).eq("thread_id", parsed.data.threadId);
  revalidatePath(`${forumPath(parsed.data.courseId)}/${parsed.data.threadId}`);
  revalidatePath(forumPath(parsed.data.courseId));
}
