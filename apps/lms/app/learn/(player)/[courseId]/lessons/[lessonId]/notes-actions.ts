"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { createClient } from "@/lib/supabase/server";

// Private lesson notes and bookmarks. Writes run as the signed-in user; lms
// RLS keeps every note and bookmark visible and editable by its owner only.

export type NoteState = { ok: boolean; message: string | null; saved?: number };

const uuid = z.string().uuid();
const body = z.string().trim().min(1, "Write something first.").max(5000, "Keep notes under 5,000 characters.");
const seconds = z
  .string()
  .optional()
  .transform((v) => (v ? Number.parseInt(v, 10) : null))
  .refine((v) => v === null || (Number.isInteger(v) && v >= 0 && v <= 86_400), "Check the video time.");

function refresh(courseId: string, lessonId: string) {
  revalidatePath(`/learn/${courseId}/lessons/${lessonId}`);
  revalidatePath(`/learn/${courseId}/notes`);
}

export async function addNote(_prev: NoteState, formData: FormData): Promise<NoteState> {
  const parsed = z
    .object({ courseId: uuid, lessonId: uuid, body, videoSeconds: seconds })
    .safeParse({
      courseId: formData.get("courseId"),
      lessonId: formData.get("lessonId"),
      body: formData.get("body") ?? "",
      videoSeconds: formData.get("videoSeconds") || undefined,
    });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check your note." };
  const d = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase
    .schema("lms")
    .from("lesson_notes")
    .insert({ lesson_id: d.lessonId, body: d.body, video_seconds: d.videoSeconds });
  if (error) return { ok: false, message: "Couldn't save your note." };
  refresh(d.courseId, d.lessonId);
  return { ok: true, message: null, saved: Date.now() };
}

export async function updateNote(_prev: NoteState, formData: FormData): Promise<NoteState> {
  const parsed = z
    .object({ courseId: uuid, lessonId: uuid, noteId: uuid, body })
    .safeParse({
      courseId: formData.get("courseId"),
      lessonId: formData.get("lessonId"),
      noteId: formData.get("noteId"),
      body: formData.get("body") ?? "",
    });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check your note." };
  const d = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.schema("lms").from("lesson_notes").update({ body: d.body }).eq("id", d.noteId).select("id");
  if (error || !data?.length) return { ok: false, message: "Couldn't save your note." };
  refresh(d.courseId, d.lessonId);
  return { ok: true, message: null, saved: Date.now() };
}

export async function deleteNote(formData: FormData) {
  const parsed = z
    .object({ courseId: uuid, lessonId: uuid, noteId: uuid })
    .safeParse({ courseId: formData.get("courseId"), lessonId: formData.get("lessonId"), noteId: formData.get("noteId") });
  if (!parsed.success) return;
  const supabase = await createClient();
  await supabase.schema("lms").from("lesson_notes").delete().eq("id", parsed.data.noteId);
  refresh(parsed.data.courseId, parsed.data.lessonId);
}

export async function toggleBookmark(formData: FormData) {
  const parsed = z
    .object({ courseId: uuid, lessonId: uuid, bookmarked: z.enum(["true", "false"]) })
    .safeParse({ courseId: formData.get("courseId"), lessonId: formData.get("lessonId"), bookmarked: formData.get("bookmarked") });
  if (!parsed.success) return;
  const { courseId, lessonId, bookmarked } = parsed.data;
  const supabase = await createClient();
  const table = supabase.schema("lms").from("lesson_bookmarks");
  // Bookmarks belong to the signed-in user; RLS limits the delete to their own.
  if (bookmarked === "true") await table.delete().eq("lesson_id", lessonId);
  else await table.insert({ lesson_id: lessonId });
  refresh(courseId, lessonId);
}
