"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { z } from "zod";

import { emailAnnouncement, emailConfigured } from "@/lib/email";
import { hasContent, sanitizeLessonHtml } from "@/lib/rich-text";
import { createClient } from "@/lib/supabase/server";

// Announcements for course staff. Writes run as the signed-in user, so lms
// RLS (course managers only) and the insert trigger decide what's allowed.

export type FormState = { ok: boolean; message: string | null; saved?: number };

const MAX_BODY = 50_000;
const uuid = z.string().uuid();
const fields = z.object({
  courseId: uuid,
  title: z.string().trim().min(1, "Enter a title.").max(200, "Keep the title under 200 characters."),
  body: z.string().max(MAX_BODY * 2, "The message is too long."),
  isPinned: z.boolean(),
});

function read(formData: FormData) {
  return fields.safeParse({
    courseId: formData.get("courseId"),
    title: formData.get("title"),
    body: formData.get("body") ?? "",
    isPinned: formData.get("isPinned") === "on",
  });
}

function cleanBody(raw: string): string | null {
  const html = sanitizeLessonHtml(raw);
  if (html.length > MAX_BODY) return null;
  return hasContent(html) ? html : "";
}

function refresh(courseId: string) {
  revalidatePath(`/learn/${courseId}`);
  revalidatePath(`/learn/${courseId}/announcements`);
  revalidatePath(`/learn/${courseId}/manage/announcements`);
}

export async function postAnnouncement(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = read(formData);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the announcement." };
  const d = parsed.data;
  const body = cleanBody(d.body);
  if (body === null) return { ok: false, message: "The message is too long." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .schema("lms")
    .from("announcements")
    .insert({ course_id: d.courseId, title: d.title, body, is_pinned: d.isPinned })
    .select("id")
    .single();
  if (error || !data) return { ok: false, message: "You don't have permission to post in this course." };
  const email = formData.get("emailStudents") === "on" && emailConfigured();
  if (email) {
    // Sent after the response, so a big class doesn't hold up the form.
    after(() =>
      emailAnnouncement(d.courseId, data.id as string)
        .then(() => revalidatePath(`/learn/${d.courseId}/manage/announcements`))
        .catch((e) => console.error("announcement email failed", e)),
    );
  }
  refresh(d.courseId);
  return {
    ok: true,
    message: email ? "Posted. Students can see it on the course page, and it's being emailed to them." : "Posted. Students can see it on the course page.",
    saved: Date.now(),
  };
}

export async function updateAnnouncement(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = read(formData);
  const announcementId = uuid.safeParse(formData.get("announcementId"));
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the announcement." };
  if (!announcementId.success) return { ok: false, message: "Announcement not found." };
  const d = parsed.data;
  const body = cleanBody(d.body);
  if (body === null) return { ok: false, message: "The message is too long." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .schema("lms")
    .from("announcements")
    .update({ title: d.title, body, is_pinned: d.isPinned })
    .eq("id", announcementId.data)
    .eq("course_id", d.courseId)
    .select("id");
  if (error || !data?.length) return { ok: false, message: "You don't have permission to change this announcement." };
  refresh(d.courseId);
  redirect(`/learn/${d.courseId}/manage/announcements`);
}

export async function setPinned(formData: FormData) {
  const parsed = z
    .object({ courseId: uuid, announcementId: uuid, pinned: z.enum(["true", "false"]) })
    .safeParse({ courseId: formData.get("courseId"), announcementId: formData.get("announcementId"), pinned: formData.get("pinned") });
  if (!parsed.success) return;
  const supabase = await createClient();
  await supabase
    .schema("lms")
    .from("announcements")
    .update({ is_pinned: parsed.data.pinned === "true" })
    .eq("id", parsed.data.announcementId)
    .eq("course_id", parsed.data.courseId);
  refresh(parsed.data.courseId);
}

export async function deleteAnnouncement(formData: FormData) {
  const parsed = z
    .object({ courseId: uuid, announcementId: uuid })
    .safeParse({ courseId: formData.get("courseId"), announcementId: formData.get("announcementId") });
  if (!parsed.success) return;
  const supabase = await createClient();
  await supabase.schema("lms").from("announcements").delete().eq("id", parsed.data.announcementId).eq("course_id", parsed.data.courseId);
  refresh(parsed.data.courseId);
}
