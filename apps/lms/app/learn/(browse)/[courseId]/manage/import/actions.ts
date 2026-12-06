"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { MAX_LESSONS, MAX_NOTE_BYTES, MAX_SECTIONS, lessonHtml, parseNote, textToLines, type NoteOutline } from "@/lib/note-outline";
import { docxToLines } from "@/lib/docx-text";
import { pdfToLines } from "@/lib/pdf-text";
import { MAX_LESSON_HTML, hasContent, sanitizeLessonHtml } from "@/lib/rich-text";
import { createClient } from "@/lib/supabase/server";
import { parseYouTubeId } from "@/lib/youtube";

// Lecture-note import: read the uploaded PDF or Word file into an outline for the
// lecturer to check, then create the sections and lessons. Both steps run
// as the signed-in user, so lms RLS allows them only for course managers.



export type PreviewState =
  | { ok: false; message: string | null }
  | { ok: true; fileName: string; outline: NoteOutline };

export type ImportState = { ok: boolean; message: string | null; sections?: number; lessons?: number };

const uuid = z.string().uuid();
const DOCX_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

async function managedCourse(courseId: string) {
  const supabase = await createClient();
  const lms = supabase.schema("lms");
  const [{ data: canManage }, { data: course }] = await Promise.all([
    lms.rpc("can_manage_course", { p_course_id: courseId }),
    supabase.from("courses").select("id, institution_id").eq("id", courseId).maybeSingle(),
  ]);
  return canManage && course ? { lms, course } : null;
}

export async function previewNote(_prev: PreviewState, formData: FormData): Promise<PreviewState> {
  const courseId = uuid.safeParse(formData.get("courseId"));
  const file = formData.get("file");
  if (!courseId.success) return { ok: false, message: "Course not found." };
  if (!(file instanceof File) || file.size === 0) return { ok: false, message: "Choose your lecture note (PDF or Word)." };
  if (file.size > MAX_NOTE_BYTES) return { ok: false, message: "The file is larger than 4 MB. Compress its pictures or split the note into parts." };
  if (!(await managedCourse(courseId.data))) return { ok: false, message: "You don't manage this course." };

  const name = file.name.toLowerCase();
  const isWord = name.endsWith(".docx") || file.type === DOCX_TYPE;
  let lines: string[];
  try {
    if (file.type === "application/pdf" || name.endsWith(".pdf")) {
      lines = await pdfToLines(new Uint8Array(await file.arrayBuffer()));
    } else if (isWord) {
      lines = await docxToLines(new Uint8Array(await file.arrayBuffer()));
    } else if (name.endsWith(".doc")) {
      return { ok: false, message: "That's an old Word file (.doc). Open it in Word, choose Save As › Word Document (.docx), and upload that." };
    } else if (/\.(txt|md)$/.test(name) || file.type.startsWith("text/")) {
      lines = textToLines(await file.text());
    } else {
      return { ok: false, message: "Upload a PDF or a Word document (.docx)." };
    }
  } catch (error) {
    console.error("[note-import] could not read file", error instanceof Error ? error.message : error);
    return {
      ok: false,
      message: isWord
        ? "That Word file couldn't be read. Open it in Word, save it again as .docx (without a password), and try again."
        : "That PDF couldn't be read. If it's password-protected, save an unprotected copy and try again.",
    };
  }

  if (!lines.some((l) => l.trim())) {
    return {
      ok: false,
      message: isWord
        ? "No text was found in this Word file."
        : "No text was found in this PDF. Scanned pages are pictures, not text: upload the Word file, or save it from Word or Google Docs as PDF.",
    };
  }

  const outline = parseNote(lines);
  const lessonCount = outline.sections.reduce((n, s) => n + s.lessons.length, 0);
  if (outline.sections.length === 0) {
    return {
      ok: false,
      message: 'No sections were found. Start each section on its own line with "SECTION 1: Title" and each subsection with "1.1 Title" as in the sample, or in Word use the Heading 1 style for sections and Heading 2 for subsections.',
    };
  }
  if (outline.sections.length > MAX_SECTIONS || lessonCount > MAX_LESSONS) {
    return { ok: false, message: `That's more than ${MAX_SECTIONS} sections or ${MAX_LESSONS} lessons. Split the note into smaller files.` };
  }
  return { ok: true, fileName: file.name, outline };
}

const blockSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("p"), text: z.string().max(100_000) }),
  z.object({ kind: z.literal("heading"), text: z.string().max(500) }),
  z.object({ kind: z.literal("list"), ordered: z.boolean(), items: z.array(z.string().max(20_000)).max(500) }),
]);
const outlineSchema = z.object({
  sections: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(160),
        lessons: z
          .array(
            z.object({
              title: z.string().trim().min(1).max(200),
              videoId: z.string().nullable(),
              blocks: z.array(blockSchema).max(2000),
            })
          )
          .min(1)
          .max(MAX_LESSONS),
      })
    )
    .min(1)
    .max(MAX_SECTIONS),
});

export async function importNote(_prev: ImportState, formData: FormData): Promise<ImportState> {
  const courseId = uuid.safeParse(formData.get("courseId"));
  if (!courseId.success) return { ok: false, message: "Course not found." };
  let raw: unknown;
  try {
    raw = JSON.parse(String(formData.get("outline") ?? ""));
  } catch {
    return { ok: false, message: "Upload the note again." };
  }
  const parsed = outlineSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, message: "Upload the note again." };
  const publish = formData.get("publish") === "on";

  const managed = await managedCourse(courseId.data);
  if (!managed) return { ok: false, message: "You don't manage this course." };
  const { lms, course } = managed;

  // Lesson rows, checked again here: video ids re-validated and the HTML sanitised.
  const sections = parsed.data.sections.map((s) => ({
    title: s.title,
    lessons: s.lessons.flatMap((l) => {
      const videoId = l.videoId && parseYouTubeId(l.videoId) === l.videoId ? l.videoId : null;
      const html = sanitizeLessonHtml(lessonHtml(l.blocks));
      const body = hasContent(html) ? html : null;
      if (!videoId && !body) return [];
      return [{ title: l.title, videoId, body: body && body.length <= MAX_LESSON_HTML ? body : body?.slice(0, MAX_LESSON_HTML) ?? null }];
    }),
  })).filter((s) => s.lessons.length > 0);
  if (!sections.length) return { ok: false, message: "There was nothing to import." };

  const { data: last } = await lms
    .from("sections")
    .select("position")
    .eq("course_id", course.id)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  const start = (last?.position ?? -1) + 1;

  const { data: created, error } = await lms
    .from("sections")
    .insert(sections.map((s, i) => ({ course_id: course.id, institution_id: course.institution_id, title: s.title, position: start + i })))
    .select("id, position");
  if (error || !created || created.length !== sections.length) {
    return { ok: false, message: "You don't have permission to add sections to this course." };
  }
  const idAt = new Map(created.map((c) => [c.position as number, c.id as string]));

  const lessonRows = sections.flatMap((s, i) =>
    s.lessons.map((l, j) => ({
      course_id: course.id,
      institution_id: course.institution_id,
      section_id: idAt.get(start + i)!,
      kind: l.videoId ? "video" : "article",
      title: l.title,
      youtube_video_id: l.videoId,
      body: l.body,
      position: j,
      is_published: publish,
    }))
  );
  const { error: lessonError } = await lms.from("lessons").insert(lessonRows);
  if (lessonError) {
    // Don't leave empty sections behind (their lessons go with them).
    await lms.from("sections").delete().in("id", created.map((c) => c.id as string));
    console.error("[note-import] lesson insert failed", lessonError.message);
    return { ok: false, message: "Couldn't create the lessons. Nothing was imported; try again." };
  }

  revalidatePath(`/learn/${course.id}`);
  revalidatePath(`/learn/${course.id}/manage`);
  return {
    ok: true,
    message: null,
    sections: sections.length,
    lessons: lessonRows.length,
  };
}
