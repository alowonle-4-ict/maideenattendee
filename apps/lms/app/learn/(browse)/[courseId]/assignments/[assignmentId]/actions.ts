"use server";

import { randomUUID } from "node:crypto";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { ASSIGNMENT_BUCKET, FILE_TYPES, checkFile, extensionOf, safeFileName, submissionFolder } from "@/lib/assignment-files";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// Submitting an assignment, in three steps so files go straight to storage
// instead of through Vercel (4.5 MB request limit):
//   1. prepareUploads: checks the student may submit and returns one-time
//      signed upload URLs for their own folder.
//   2. The browser uploads each file to its URL.
//   3. submitAssignment: saves the submission as the student (the database
//      checks enrolment, deadline and marking) and records the files after
//      confirming they're in the student's folder.

const uuid = z.string().uuid();
const fileMeta = z.object({ name: z.string().min(1).max(255), size: z.number().int().nonnegative() });

type Context =
  | { ok: false; message: string }
  | {
      ok: true;
      userId: string;
      folder: string;
      maxFiles: number;
      supabase: Awaited<ReturnType<typeof createClient>>;
      assignment: { id: string; course_id: string; institution_id: string };
      existing: { id: string; status: string } | null;
    };

async function studentContext(courseId: string, assignmentId: string): Promise<Context> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sign in again." };
  const lms = supabase.schema("lms");
  const [{ data: assignment }, { data: registration }, { data: existing }] = await Promise.all([
    // RLS returns only published assignments of courses the student can view.
    lms
      .from("assignments")
      .select("id, course_id, institution_id, due_at, allow_late, max_files, is_published")
      .eq("id", assignmentId)
      .eq("course_id", courseId)
      .maybeSingle(),
    supabase.from("course_registrations").select("course_id").eq("course_id", courseId).eq("student_id", user.id).eq("status", "registered").maybeSingle(),
    lms.from("assignment_submissions").select("id, status").eq("assignment_id", assignmentId).eq("student_id", user.id).maybeSingle(),
  ]);
  if (!assignment || !assignment.is_published) return { ok: false, message: "Assignment not found." };
  if (!registration) return { ok: false, message: "Only students enrolled in this course can submit." };
  if (existing?.status === "graded") return { ok: false, message: "This work has been marked and can no longer be changed." };
  if (assignment.due_at && Date.now() > Date.parse(assignment.due_at as string) && !assignment.allow_late) {
    return { ok: false, message: "The deadline has passed." };
  }
  return {
    ok: true,
    userId: user.id,
    supabase,
    maxFiles: assignment.max_files as number,
    folder: submissionFolder({
      institutionId: assignment.institution_id as string,
      courseId: assignment.course_id as string,
      assignmentId: assignment.id as string,
      studentId: user.id,
    }),
    assignment: { id: assignment.id as string, course_id: assignment.course_id as string, institution_id: assignment.institution_id as string },
    existing: existing ? { id: existing.id as string, status: existing.status as string } : null,
  };
}

export type PrepareResult = { ok: true; uploads: { path: string; token: string }[] } | { ok: false; message: string };

export async function prepareUploads(courseId: string, assignmentId: string, files: { name: string; size: number }[]): Promise<PrepareResult> {
  if (!uuid.safeParse(courseId).success || !uuid.safeParse(assignmentId).success) return { ok: false, message: "Assignment not found." };
  const list = z.array(fileMeta).min(1, "Choose at least one file.").max(10).safeParse(files);
  if (!list.success) return { ok: false, message: list.error.issues[0]?.message ?? "Check the files." };

  const ctx = await studentContext(courseId, assignmentId);
  if (!ctx.ok) return ctx;
  if (list.data.length > ctx.maxFiles) return { ok: false, message: `Attach at most ${ctx.maxFiles} file${ctx.maxFiles === 1 ? "" : "s"}.` };
  for (const f of list.data) {
    const problem = checkFile(f);
    if (problem) return { ok: false, message: problem };
  }

  const storage = createAdminClient().storage.from(ASSIGNMENT_BUCKET);
  const uploads: { path: string; token: string }[] = [];
  for (const f of list.data) {
    const path = `${ctx.folder}${randomUUID().slice(0, 8)}-${safeFileName(f.name)}`;
    const { data, error } = await storage.createSignedUploadUrl(path);
    if (error || !data) return { ok: false, message: "Couldn't prepare the upload. Try again." };
    uploads.push({ path, token: data.token });
  }
  return { ok: true, uploads };
}

export type SubmitResult = { ok: boolean; message: string };

export async function submitAssignment(
  courseId: string,
  assignmentId: string,
  comment: string,
  uploaded: { path: string; name: string }[]
): Promise<SubmitResult> {
  if (!uuid.safeParse(courseId).success || !uuid.safeParse(assignmentId).success) return { ok: false, message: "Assignment not found." };
  const list = z
    .array(z.object({ path: z.string().min(1).max(500), name: z.string().trim().min(1).max(255) }))
    .min(1, "Attach at least one file.")
    .max(10)
    .safeParse(uploaded);
  if (!list.success) return { ok: false, message: list.error.issues[0]?.message ?? "Check the files." };
  const note = comment.trim().slice(0, 5000);

  const ctx = await studentContext(courseId, assignmentId);
  if (!ctx.ok) return ctx;
  if (list.data.length > ctx.maxFiles) return { ok: false, message: `Attach at most ${ctx.maxFiles} files.` };

  // Each file must be in this student's folder for this assignment, and really uploaded.
  const admin = createAdminClient();
  const storage = admin.storage.from(ASSIGNMENT_BUCKET);
  const { data: objects } = await storage.list(ctx.folder.slice(0, -1), { limit: 100 });
  const inFolder = new Map((objects ?? []).map((o) => [`${ctx.folder}${o.name}`, o]));
  const rows: { storage_path: string; file_name: string; mime_type: string; size_bytes: number }[] = [];
  for (const f of list.data) {
    const object = inFolder.get(f.path);
    const relative = f.path.slice(ctx.folder.length);
    if (!f.path.startsWith(ctx.folder) || relative.includes("/") || !object) {
      return { ok: false, message: "An upload didn't finish. Choose the files and submit again." };
    }
    const size = Number((object.metadata as { size?: number } | null)?.size ?? 0);
    const problem = checkFile({ name: f.name, size });
    if (problem) return { ok: false, message: problem };
    rows.push({ storage_path: f.path, file_name: f.name, mime_type: FILE_TYPES[extensionOf(f.name)], size_bytes: size });
  }

  // Save as the student: the database enforces enrolment, deadline and marking.
  const lms = ctx.supabase.schema("lms");
  let submissionId: string;
  if (ctx.existing) {
    const { data, error } = await lms
      .from("assignment_submissions")
      .update({ comment: note || null })
      .eq("id", ctx.existing.id)
      .select("id");
    if (error || !data?.length) return { ok: false, message: error?.message.includes("deadline") ? "The deadline has passed." : "Couldn't resubmit. This work may have been marked." };
    submissionId = ctx.existing.id;
  } else {
    const { data, error } = await lms
      .from("assignment_submissions")
      .insert({ assignment_id: assignmentId, comment: note || null })
      .select("id")
      .single();
    if (error || !data) return { ok: false, message: error?.message.includes("deadline") ? "The deadline has passed." : "Couldn't submit. Check you're enrolled in this course." };
    submissionId = data.id as string;
  }

  // Replace the file list: new rows in, old rows and objects out.
  const db = admin.schema("lms");
  const { data: oldFiles } = await db.from("assignment_files").select("id, storage_path").eq("submission_id", submissionId);
  const { error: insertError } = await db.from("assignment_files").insert(
    rows.map((r) => ({ ...r, submission_id: submissionId, course_id: ctx.assignment.course_id, institution_id: ctx.assignment.institution_id }))
  );
  if (insertError) return { ok: false, message: "Couldn't save your files. Try again." };
  if (oldFiles?.length) await db.from("assignment_files").delete().in("id", oldFiles.map((f) => f.id as string));
  // Anything else in the folder (earlier versions, unfinished uploads) is removed.
  const keep = new Set(rows.map((r) => r.storage_path));
  const stale = [...inFolder.keys()].filter((p) => !keep.has(p));
  if (stale.length) await storage.remove(stale);

  revalidatePath(`/learn/${courseId}/assignments/${assignmentId}`);
  revalidatePath(`/learn/${courseId}/manage/assignments/${assignmentId}`);
  return { ok: true, message: ctx.existing ? "Resubmitted. Your new files replace the old ones." : "Submitted." };
}
