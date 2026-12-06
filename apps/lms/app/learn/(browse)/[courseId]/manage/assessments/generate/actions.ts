"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { generateQuestions } from "@/lib/question-gen";
import type { GeneratedQuestion } from "@/lib/question-gen-utils";
import { parseQuestionFields } from "@/lib/question-input";
import { htmlToPlainText } from "@/lib/rich-text";
import { createClient } from "@/lib/supabase/server";

// Generate quiz questions from lesson notes, then save the ones the
// lecturer keeps. Both run as the signed-in user, so lms RLS limits them to
// course managers; generation checks can_manage_course before calling the AI.

export type GenerateState =
  | { ok: false; message: string | null }
  | { ok: true; questions: GeneratedQuestion[]; truncated: boolean; runId: number };

export type SaveState = { ok: boolean; message: string | null; assessmentId?: string; saved?: number };

const uuid = z.string().uuid();

export async function generateFromNotes(_prev: GenerateState, formData: FormData): Promise<GenerateState> {
  const parsed = z
    .object({
      courseId: uuid,
      lessonIds: z.array(uuid).min(1, "Choose at least one lesson.").max(400),
      mcqCount: z.coerce.number().int().min(0).max(50),
      essayCount: z.coerce.number().int().min(0).max(10),
      essayMarks: z.coerce.number().min(1).max(100),
      difficulty: z.enum(["easy", "medium", "hard"]),
    })
    .safeParse({
      courseId: formData.get("courseId"),
      lessonIds: formData.getAll("lessonIds"),
      mcqCount: formData.get("mcqCount"),
      essayCount: formData.get("essayCount"),
      essayMarks: formData.get("essayMarks") || 10,
      difficulty: formData.get("difficulty"),
    });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the form." };
  const d = parsed.data;
  if (d.mcqCount + d.essayCount === 0) return { ok: false, message: "Ask for at least one question." };

  const supabase = await createClient();
  const lms = supabase.schema("lms");
  const [{ data: canManage }, { data: course }, { data: lessons }] = await Promise.all([
    lms.rpc("can_manage_course", { p_course_id: d.courseId }),
    supabase.from("courses").select("code, title").eq("id", d.courseId).maybeSingle(),
    lms
      .from("lessons")
      .select("id, title, body, position, section:sections(position)")
      .eq("course_id", d.courseId)
      .in("id", d.lessonIds),
  ]);
  if (!canManage || !course) return { ok: false, message: "You don't manage this course." };

  type Row = { title: string; body: string | null; position: number; section: { position: number } | null };
  const notes = ((lessons ?? []) as unknown as Row[])
    .sort((a, b) => (a.section?.position ?? 0) - (b.section?.position ?? 0) || a.position - b.position)
    .map((l) => ({ lesson: l.title, text: l.body ? htmlToPlainText(l.body) : "" }))
    .filter((n) => n.text.length > 0);
  if (!notes.length) return { ok: false, message: "The chosen lessons have no text to write questions from." };

  const result = await generateQuestions({
    courseTitle: `${course.code} ${course.title}`,
    notes,
    mcqCount: d.mcqCount,
    essayCount: d.essayCount,
    essayMarks: d.essayMarks,
    difficulty: d.difficulty,
  });
  if (!result.ok) return { ok: false, message: result.message };
  return { ok: true, questions: result.questions, truncated: result.truncated, runId: Date.now() };
}

const questionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("single_choice"),
    prompt: z.string().trim().min(1).max(5000),
    options: z.array(z.string().trim().min(1, "An option is empty.").max(1000)).min(2).max(6),
    correctIndex: z.number().int().min(0),
    points: z.number().min(0.25).max(100),
  }),
  z.object({
    type: z.literal("essay"),
    prompt: z.string().trim().min(1).max(5000),
    guide: z.string().max(5000),
    points: z.number().min(0.25).max(100),
  }),
]);

export async function saveGeneratedQuestions(_prev: SaveState, formData: FormData): Promise<SaveState> {
  const courseId = uuid.safeParse(formData.get("courseId"));
  if (!courseId.success) return { ok: false, message: "Course not found." };
  const target = String(formData.get("assessmentId") ?? "");
  const newTitle = String(formData.get("newTitle") ?? "").trim().slice(0, 200);

  let raw: unknown;
  try {
    raw = JSON.parse(String(formData.get("questions") ?? "[]"));
  } catch {
    return { ok: false, message: "Generate the questions again." };
  }
  const parsed = z.array(questionSchema).min(1, "Tick at least one question to keep.").max(60).safeParse(raw);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the questions." };

  // Same checks as adding a question by hand.
  const rows: { type: "single_choice" | "essay"; prompt: string; points: number; content: object; key: object }[] = [];
  for (const [i, q] of parsed.data.entries()) {
    if (q.type === "essay") {
      rows.push({ type: "essay", prompt: q.prompt, points: q.points, content: {}, key: { guide: q.guide.trim() } });
      continue;
    }
    if (q.correctIndex >= q.options.length) return { ok: false, message: `Question ${i + 1}: choose the correct option.` };
    const fields = parseQuestionFields("single_choice", {
      options: q.options.map((o, j) => (j === q.correctIndex ? `*${o}` : o)).join("\n"),
    });
    if (!fields.ok) return { ok: false, message: `Question ${i + 1}: ${fields.message}` };
    rows.push({ type: "single_choice", prompt: q.prompt, points: q.points, content: fields.content, key: fields.key });
  }

  const supabase = await createClient();
  const lms = supabase.schema("lms");
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: course } = await supabase.from("courses").select("id, institution_id").eq("id", courseId.data).maybeSingle();
  if (!course || !user) return { ok: false, message: "Course not found." };

  // Into an existing quiz of this course, or a new draft quiz.
  let assessmentId: string;
  let createdQuiz = false;
  if (target === "new") {
    if (!newTitle) return { ok: false, message: "Give the new quiz a title." };
    const { data, error } = await lms
      .from("assessments")
      .insert({ course_id: course.id, institution_id: course.institution_id, title: newTitle })
      .select("id")
      .single();
    if (error || !data) return { ok: false, message: "You don't have permission to add quizzes to this course." };
    assessmentId = data.id as string;
    createdQuiz = true;
  } else {
    const { data } = await lms.from("assessments").select("id").eq("id", target).eq("course_id", course.id).maybeSingle();
    if (!data) return { ok: false, message: "Choose a quiz to add the questions to." };
    assessmentId = data.id as string;
  }

  const fail = async (message: string, questionIds: string[] = []) => {
    if (questionIds.length) await lms.from("questions").delete().in("id", questionIds);
    if (createdQuiz) await lms.from("assessments").delete().eq("id", assessmentId);
    return { ok: false, message };
  };

  const { data: inserted, error } = await lms
    .from("questions")
    .insert(
      rows.map((r) => ({
        institution_id: course.institution_id,
        course_id: course.id,
        type: r.type,
        prompt: r.prompt,
        points: r.points,
        content: r.content,
        created_by: user.id,
      }))
    )
    .select("id");
  if (error || !inserted || inserted.length !== rows.length) {
    return fail("You don't have permission to add questions here.", (inserted ?? []).map((q) => q.id as string));
  }
  const ids = inserted.map((q) => q.id as string);

  const { data: last } = await lms
    .from("assessment_items")
    .select("position")
    .eq("assessment_id", assessmentId)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  const start = (last?.position ?? -1) + 1;

  const [{ error: keyError }, { error: itemError }] = await Promise.all([
    lms.from("question_keys").insert(ids.map((id, i) => ({ question_id: id, institution_id: course.institution_id, answer: rows[i].key }))),
    lms.from("assessment_items").insert(
      ids.map((id, i) => ({ institution_id: course.institution_id, assessment_id: assessmentId, question_id: id, position: start + i }))
    ),
  ]);
  if (keyError || itemError) {
    await lms.from("assessment_items").delete().in("question_id", ids);
    return fail("Couldn't save the questions. Nothing was added; try again.", ids);
  }

  revalidatePath(`/learn/${course.id}/manage/assessments`);
  revalidatePath(`/learn/${course.id}/manage/assessments/${assessmentId}`);
  return { ok: true, message: null, assessmentId, saved: ids.length };
}
