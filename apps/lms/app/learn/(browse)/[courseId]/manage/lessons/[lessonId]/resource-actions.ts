"use server";

import { randomUUID } from "node:crypto";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { FILE_TYPES, extensionOf, safeFileName } from "@/lib/assignment-files";
import { RESOURCE_BUCKET, checkResource, resourceFolder, roomFor } from "@/lib/lesson-resources";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// Attaching files to a lesson, in three steps so files go straight to storage
// instead of through Vercel (4.5 MB request limit):
//   1. prepareResourceUploads: checks the user manages the course and returns
//      one-time signed upload URLs in the lesson's folder.
//   2. The browser uploads each file to its URL.
//   3. saveResources: confirms each file really is in that folder and records
//      it. Rows are written with the service role, only after these checks.

const uuid = z.string().uuid();
const fileMeta = z.object({ name: z.string().min(1).max(255), size: z.number().int().nonnegative() });

type Context =
  | { ok: false; message: string }
  | { ok: true; folder: string; userId: string; existing: number; lesson: { id: string; course_id: string } };

async function staffContext(courseId: string, lessonId: string): Promise<Context> {
  if (!uuid.safeParse(courseId).success || !uuid.safeParse(lessonId).success) return { ok: false, message: "Lesson not found." };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sign in again." };
  const lms = supabase.schema("lms");
  const [{ data: canManage }, { data: lesson }] = await Promise.all([
    lms.rpc("can_manage_course", { p_course_id: courseId }),
    lms.from("lessons").select("id, course_id, institution_id").eq("id", lessonId).eq("course_id", courseId).maybeSingle(),
  ]);
  if (!canManage) return { ok: false, message: "You can't add files to this course." };
  if (!lesson) return { ok: false, message: "Lesson not found." };
  const { count } = await createAdminClient().schema("lms").from("lesson_resources").select("id", { count: "exact", head: true }).eq("lesson_id", lessonId);
  return {
    ok: true,
    userId: user.id,
    existing: count ?? 0,
    folder: resourceFolder({ institutionId: lesson.institution_id as string, courseId, lessonId }),
    lesson: { id: lesson.id as string, course_id: lesson.course_id as string },
  };
}

function refresh(courseId: string, lessonId: string) {
  revalidatePath(`/learn/${courseId}/manage/lessons/${lessonId}`);
  revalidatePath(`/learn/${courseId}/lessons/${lessonId}`);
}

export type PrepareResult = { ok: true; uploads: { path: string; token: string }[] } | { ok: false; message: string };

export async function prepareResourceUploads(courseId: string, lessonId: string, files: { name: string; size: number }[]): Promise<PrepareResult> {
  const list = z.array(fileMeta).min(1, "Choose at least one file.").max(10).safeParse(files);
  if (!list.success) return { ok: false, message: list.error.issues[0]?.message ?? "Check the files." };
  const ctx = await staffContext(courseId, lessonId);
  if (!ctx.ok) return ctx;
  const room = roomFor(ctx.existing, list.data.length);
  if (room) return { ok: false, message: room };
  for (const f of list.data) {
    const problem = checkResource(f);
    if (problem) return { ok: false, message: problem };
  }

  const storage = createAdminClient().storage.from(RESOURCE_BUCKET);
  const uploads: { path: string; token: string }[] = [];
  for (const f of list.data) {
    const path = `${ctx.folder}${randomUUID().slice(0, 8)}-${safeFileName(f.name)}`;
    const { data, error } = await storage.createSignedUploadUrl(path);
    if (error || !data) return { ok: false, message: "Couldn't prepare the upload. Try again." };
    uploads.push({ path, token: data.token });
  }
  return { ok: true, uploads };
}

export type SaveResult = { ok: boolean; message: string };

export async function saveResources(courseId: string, lessonId: string, uploaded: { path: string; name: string }[]): Promise<SaveResult> {
  const list = z
    .array(z.object({ path: z.string().min(1).max(500), name: z.string().trim().min(1).max(255) }))
    .min(1, "Choose at least one file.")
    .max(10)
    .safeParse(uploaded);
  if (!list.success) return { ok: false, message: list.error.issues[0]?.message ?? "Check the files." };
  const ctx = await staffContext(courseId, lessonId);
  if (!ctx.ok) return ctx;
  const room = roomFor(ctx.existing, list.data.length);
  if (room) return { ok: false, message: room };

  // Each file must be in this lesson's folder and really uploaded.
  const admin = createAdminClient();
  const { data: objects } = await admin.storage.from(RESOURCE_BUCKET).list(ctx.folder.slice(0, -1), { limit: 1000 });
  const inFolder = new Map((objects ?? []).map((o) => [`${ctx.folder}${o.name}`, o]));
  const rows: { lesson_id: string; storage_path: string; file_name: string; mime_type: string; size_bytes: number; uploaded_by: string }[] = [];
  for (const f of list.data) {
    const object = inFolder.get(f.path);
    if (!f.path.startsWith(ctx.folder) || f.path.slice(ctx.folder.length).includes("/") || !object) {
      return { ok: false, message: "An upload didn't finish. Choose the files and try again." };
    }
    const size = Number((object.metadata as { size?: number } | null)?.size ?? 0);
    const problem = checkResource({ name: f.name, size });
    if (problem) return { ok: false, message: problem };
    rows.push({
      lesson_id: lessonId,
      storage_path: f.path,
      file_name: f.name,
      mime_type: FILE_TYPES[extensionOf(f.name)],
      size_bytes: size,
      uploaded_by: ctx.userId,
    });
  }

  const { error } = await admin.schema("lms").from("lesson_resources").insert(rows);
  if (error) return { ok: false, message: "Couldn't save the files. Try again." };
  refresh(courseId, lessonId);
  return { ok: true, message: rows.length === 1 ? "File added." : `${rows.length} files added.` };
}

export async function deleteResource(formData: FormData) {
  const parsed = z
    .object({ courseId: uuid, lessonId: uuid, resourceId: uuid })
    .safeParse({ courseId: formData.get("courseId"), lessonId: formData.get("lessonId"), resourceId: formData.get("resourceId") });
  if (!parsed.success) return;
  const { courseId, lessonId, resourceId } = parsed.data;
  const ctx = await staffContext(courseId, lessonId);
  if (!ctx.ok) return;
  const db = createAdminClient().schema("lms");
  const { data } = await db.from("lesson_resources").delete().eq("id", resourceId).eq("lesson_id", lessonId).select("storage_path");
  const paths = (data ?? []).map((r) => r.storage_path as string);
  if (paths.length) await createAdminClient().storage.from(RESOURCE_BUCKET).remove(paths);
  refresh(courseId, lessonId);
}
