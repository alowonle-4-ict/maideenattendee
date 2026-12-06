"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { MAX_LESSON_HTML, hasContent, sanitizeLessonHtml } from "@/lib/rich-text";
import { createClient } from "@/lib/supabase/server";
import { fetchYouTubeTitle, parseYouTubeId } from "@/lib/youtube";

// Every write here runs as the signed-in user, so lms RLS decides whether
// they may manage the course (assigned lecturer, TA or institution admin).

export type FormState = { ok: boolean; message: string | null };

const uuid = z.string().uuid();

async function context(courseId: string) {
  const supabase = await createClient();
  const lms = supabase.schema("lms");
  const { data: course } = await supabase
    .from("courses")
    .select("id, institution_id")
    .eq("id", courseId)
    .maybeSingle();
  return { lms, course };
}

function refresh(courseId: string) {
  revalidatePath(`/learn/${courseId}`);
  revalidatePath(`/learn/${courseId}/manage`);
}

async function nextPosition(
  lms: Awaited<ReturnType<typeof context>>["lms"],
  table: "sections" | "lessons",
  column: "course_id" | "section_id",
  value: string
) {
  const { data } = await lms
    .from(table)
    .select("position")
    .eq(column, value)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data?.position ?? -1) + 1;
}

export async function saveCourseSettings(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = z
    .object({
      courseId: uuid,
      summary: z.string().trim().max(1000),
      isPublished: z.boolean(),
      certificateEnabled: z.boolean(),
    })
    .safeParse({
      courseId: formData.get("courseId"),
      summary: formData.get("summary") ?? "",
      isPublished: formData.get("isPublished") === "on",
      certificateEnabled: formData.get("certificateEnabled") === "on",
    });
  if (!parsed.success) return { ok: false, message: "Check the course details." };

  const { lms, course } = await context(parsed.data.courseId);
  if (!course) return { ok: false, message: "Course not found." };

  const { error } = await lms.from("course_settings").upsert(
    {
      course_id: course.id,
      institution_id: course.institution_id,
      summary: parsed.data.summary || null,
      is_published: parsed.data.isPublished,
      certificate_enabled: parsed.data.certificateEnabled,
    },
    { onConflict: "course_id" }
  );
  if (error) return { ok: false, message: "You don't have permission to change this course." };

  refresh(course.id);
  return { ok: true, message: parsed.data.isPublished ? "Saved. The course is published." : "Saved as a draft." };
}

export async function addSection(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = z
    .object({ courseId: uuid, title: z.string().trim().min(1, "Enter a section title.").max(160) })
    .safeParse({ courseId: formData.get("courseId"), title: formData.get("title") });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the title." };

  const { lms, course } = await context(parsed.data.courseId);
  if (!course) return { ok: false, message: "Course not found." };

  const { error } = await lms.from("sections").insert({
    course_id: course.id,
    institution_id: course.institution_id,
    title: parsed.data.title,
    position: await nextPosition(lms, "sections", "course_id", course.id),
  });
  if (error) return { ok: false, message: "Could not add the section." };

  refresh(course.id);
  return { ok: true, message: null };
}

export async function addLesson(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = z
    .object({
      courseId: uuid,
      sectionId: uuid,
      kind: z.enum(["video", "article"]),
      youtube: z.string().trim().max(500),
      title: z.string().trim().max(200),
      body: z.string().max(MAX_LESSON_HTML, "The lesson text is too long."),
    })
    .safeParse({
      courseId: formData.get("courseId"),
      sectionId: formData.get("sectionId"),
      kind: formData.get("kind"),
      youtube: formData.get("youtube") ?? "",
      title: formData.get("title") ?? "",
      body: formData.get("body") ?? "",
    });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the lesson details." };
  const { courseId, sectionId, kind, youtube } = parsed.data;
  const body = cleanBody(parsed.data.body);
  let { title } = parsed.data;

  let videoId: string | null = null;
  if (kind === "video") {
    videoId = parseYouTubeId(youtube);
    if (!videoId) {
      return { ok: false, message: "Paste a link to a single YouTube video (playlist links aren't supported yet)." };
    }
    title ||= (await fetchYouTubeTitle(videoId)) ?? "";
  }
  if (!title) return { ok: false, message: "Enter a lesson title." };
  if (kind === "article" && !body) return { ok: false, message: "Write the reading for this lesson." };

  const { lms, course } = await context(courseId);
  if (!course) return { ok: false, message: "Course not found." };

  const { error } = await lms.from("lessons").insert({
    course_id: course.id,
    institution_id: course.institution_id,
    section_id: sectionId,
    kind,
    title,
    youtube_video_id: videoId,
    body,
    position: await nextPosition(lms, "lessons", "section_id", sectionId),
  });
  if (error) return { ok: false, message: "Could not add the lesson." };

  refresh(course.id);
  return { ok: true, message: `Added "${title}" as a draft.` };
}

const lessonRef = z.object({ courseId: uuid, lessonId: uuid });

/** Editor HTML, cleaned on the server; null when nothing visible is left. */
function cleanBody(raw: string): string | null {
  const clean = sanitizeLessonHtml(raw);
  return hasContent(clean) ? clean : null;
}

export async function updateLesson(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = lessonRef
    .extend({
      title: z.string().trim().min(1, "Enter a lesson title.").max(200),
      youtube: z.string().trim().max(500),
      body: z.string().max(MAX_LESSON_HTML, "The lesson text is too long."),
    })
    .safeParse({
      courseId: formData.get("courseId"),
      lessonId: formData.get("lessonId"),
      title: formData.get("title") ?? "",
      youtube: formData.get("youtube") ?? "",
      body: formData.get("body") ?? "",
    });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the lesson details." };
  const { courseId, lessonId, title, youtube } = parsed.data;

  const { lms } = await context(courseId);
  const { data: lesson } = await lms.from("lessons").select("id, kind").eq("id", lessonId).eq("course_id", courseId).maybeSingle();
  if (!lesson) return { ok: false, message: "Lesson not found." };

  const body = cleanBody(parsed.data.body);
  const update: { title: string; body: string | null; youtube_video_id?: string } = { title, body };
  if (lesson.kind === "video") {
    const videoId = parseYouTubeId(youtube);
    if (!videoId) return { ok: false, message: "Paste a link to a single YouTube video." };
    update.youtube_video_id = videoId;
  } else if (!body) {
    return { ok: false, message: "Write the reading for this lesson." };
  }

  const { error } = await lms.from("lessons").update(update).eq("id", lessonId).eq("course_id", courseId);
  if (error) return { ok: false, message: "You don't have permission to change this lesson." };

  refresh(courseId);
  revalidatePath(`/learn/${courseId}/lessons/${lessonId}`);
  return { ok: true, message: "Saved." };
}

export async function setLessonPublished(formData: FormData) {
  const parsed = lessonRef.extend({ publish: z.enum(["true", "false"]) }).safeParse({
    courseId: formData.get("courseId"),
    lessonId: formData.get("lessonId"),
    publish: formData.get("publish"),
  });
  if (!parsed.success) return;
  const { lms } = await context(parsed.data.courseId);
  await lms
    .from("lessons")
    .update({ is_published: parsed.data.publish === "true" })
    .eq("id", parsed.data.lessonId)
    .eq("course_id", parsed.data.courseId);
  refresh(parsed.data.courseId);
}

export async function moveLesson(formData: FormData) {
  const parsed = lessonRef.extend({ direction: z.enum(["up", "down"]) }).safeParse({
    courseId: formData.get("courseId"),
    lessonId: formData.get("lessonId"),
    direction: formData.get("direction"),
  });
  if (!parsed.success) return;
  const { lms } = await context(parsed.data.courseId);

  const { data: lesson } = await lms
    .from("lessons")
    .select("id, section_id")
    .eq("id", parsed.data.lessonId)
    .maybeSingle();
  if (!lesson) return;

  const { data: siblings } = await lms
    .from("lessons")
    .select("id")
    .eq("section_id", lesson.section_id)
    .order("position")
    .order("created_at");
  const ids = (siblings ?? []).map((s) => s.id as string);
  const from = ids.indexOf(lesson.id);
  const to = parsed.data.direction === "up" ? from - 1 : from + 1;
  if (from === -1 || to < 0 || to >= ids.length) return;

  [ids[from], ids[to]] = [ids[to], ids[from]];
  // Renumber the whole section so positions stay 0..n-1 and unique.
  await Promise.all(ids.map((id, position) => lms.from("lessons").update({ position }).eq("id", id)));
  refresh(parsed.data.courseId);
}

export async function deleteLesson(formData: FormData) {
  const parsed = lessonRef.safeParse({ courseId: formData.get("courseId"), lessonId: formData.get("lessonId") });
  if (!parsed.success) return;
  const { lms } = await context(parsed.data.courseId);
  await lms.from("lessons").delete().eq("id", parsed.data.lessonId).eq("course_id", parsed.data.courseId);
  refresh(parsed.data.courseId);
}

export async function deleteSection(formData: FormData) {
  const parsed = z
    .object({ courseId: uuid, sectionId: uuid })
    .safeParse({ courseId: formData.get("courseId"), sectionId: formData.get("sectionId") });
  if (!parsed.success) return;
  const { lms } = await context(parsed.data.courseId);
  // Only empty sections can be deleted, so lessons are never removed by accident.
  const { count } = await lms
    .from("lessons")
    .select("id", { count: "exact", head: true })
    .eq("section_id", parsed.data.sectionId);
  if ((count ?? 0) > 0) return;
  await lms.from("sections").delete().eq("id", parsed.data.sectionId).eq("course_id", parsed.data.courseId);
  refresh(parsed.data.courseId);
}
