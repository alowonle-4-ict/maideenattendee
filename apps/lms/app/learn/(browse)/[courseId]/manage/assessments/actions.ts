"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { AUTO_GRADED_TYPES } from "@/lib/grading";
import { fromLagosInput } from "@/lib/lagos-time";
import { parseQuestionFields } from "@/lib/question-input";
import { createClient } from "@/lib/supabase/server";

// All writes run as the signed-in user: lms RLS lets only course managers
// create assessments, questions and answer keys.

export type FormState = { ok: boolean; message: string | null };

const uuid = z.string().uuid();

async function lmsClient() {
  const supabase = await createClient();
  return { supabase, lms: supabase.schema("lms") };
}

function refresh(courseId: string, assessmentId?: string) {
  revalidatePath(`/learn/${courseId}`);
  revalidatePath(`/learn/${courseId}/manage/assessments`);
  if (assessmentId) {
    revalidatePath(`/learn/${courseId}/manage/assessments/${assessmentId}`);
    revalidatePath(`/learn/${courseId}/assessments/${assessmentId}`);
  }
}

export async function createAssessment(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = z
    .object({ courseId: uuid, title: z.string().trim().min(1, "Enter a title.").max(200) })
    .safeParse({ courseId: formData.get("courseId"), title: formData.get("title") });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the title." };

  const { supabase, lms } = await lmsClient();
  const { data: course } = await supabase
    .from("courses")
    .select("id, institution_id")
    .eq("id", parsed.data.courseId)
    .maybeSingle();
  if (!course) return { ok: false, message: "Course not found." };

  const { data, error } = await lms
    .from("assessments")
    .insert({ course_id: course.id, institution_id: course.institution_id, title: parsed.data.title })
    .select("id")
    .single();
  if (error || !data) return { ok: false, message: "You don't have permission to add quizzes to this course." };

  refresh(course.id);
  redirect(`/learn/${course.id}/manage/assessments/${data.id}`);
}

const optionalInt = (min: number, max: number) =>
  z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().int().min(min).max(max).nullable());

export async function saveAssessment(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = z
    .object({
      courseId: uuid,
      assessmentId: uuid,
      title: z.string().trim().min(1, "Enter a title.").max(200),
      instructions: z.string().trim().max(5000),
      timeLimit: optionalInt(1, 600),
      maxAttempts: z.coerce.number().int().min(1, "Allow at least one attempt.").max(100),
      passMark: optionalInt(0, 100),
      opensAt: z.string(),
      closesAt: z.string(),
      shuffleQuestions: z.boolean(),
      shuffleOptions: z.boolean(),
      isPublished: z.boolean(),
    })
    .safeParse({
      courseId: formData.get("courseId"),
      assessmentId: formData.get("assessmentId"),
      title: formData.get("title"),
      instructions: formData.get("instructions") ?? "",
      timeLimit: formData.get("timeLimit"),
      maxAttempts: formData.get("maxAttempts"),
      passMark: formData.get("passMark"),
      opensAt: formData.get("opensAt") ?? "",
      closesAt: formData.get("closesAt") ?? "",
      shuffleQuestions: formData.get("shuffleQuestions") === "on",
      shuffleOptions: formData.get("shuffleOptions") === "on",
      isPublished: formData.get("isPublished") === "on",
    });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the quiz settings." };
  const d = parsed.data;

  const opensAt = fromLagosInput(d.opensAt);
  const closesAt = fromLagosInput(d.closesAt);
  if (opensAt && closesAt && closesAt <= opensAt) return { ok: false, message: "The closing time must be after the opening time." };

  const { lms } = await lmsClient();
  if (d.isPublished) {
    const { count } = await lms
      .from("assessment_items")
      .select("id", { count: "exact", head: true })
      .eq("assessment_id", d.assessmentId);
    if (!count) return { ok: false, message: "Add at least one question before publishing." };
  }

  const { error } = await lms
    .from("assessments")
    .update({
      title: d.title,
      instructions: d.instructions || null,
      time_limit_minutes: d.timeLimit,
      max_attempts: d.maxAttempts,
      pass_mark: d.passMark,
      opens_at: opensAt,
      closes_at: closesAt,
      shuffle_questions: d.shuffleQuestions,
      shuffle_options: d.shuffleOptions,
      is_published: d.isPublished,
    })
    .eq("id", d.assessmentId)
    .eq("course_id", d.courseId);
  if (error) return { ok: false, message: "Couldn't save the quiz." };

  refresh(d.courseId, d.assessmentId);
  return { ok: true, message: d.isPublished ? "Saved. The quiz is published." : "Saved as a draft." };
}

export async function addQuestion(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = z
    .object({
      courseId: uuid,
      assessmentId: uuid,
      type: z.enum(AUTO_GRADED_TYPES),
      prompt: z.string().trim().min(1, "Write the question.").max(5000),
      points: z.coerce.number().min(0.25, "Marks must be at least 0.25.").max(100),
    })
    .safeParse({
      courseId: formData.get("courseId"),
      assessmentId: formData.get("assessmentId"),
      type: formData.get("type"),
      prompt: formData.get("prompt"),
      points: formData.get("points"),
    });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the question." };
  const { courseId, assessmentId, type, prompt, points } = parsed.data;

  const fields = parseQuestionFields(type, {
    options: String(formData.get("options") ?? ""),
    correct: String(formData.get("correct") ?? ""),
    accepted: String(formData.get("accepted") ?? ""),
    caseSensitive: formData.get("caseSensitive") === "on",
    value: String(formData.get("value") ?? ""),
    tolerance: String(formData.get("tolerance") ?? ""),
  });
  if (!fields.ok) return { ok: false, message: fields.message };

  const { supabase, lms } = await lmsClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: assessment } = await lms
    .from("assessments")
    .select("id, institution_id, course_id")
    .eq("id", assessmentId)
    .eq("course_id", courseId)
    .maybeSingle();
  if (!assessment) return { ok: false, message: "Quiz not found." };

  const { data: question, error } = await lms
    .from("questions")
    .insert({
      institution_id: assessment.institution_id,
      course_id: assessment.course_id,
      type,
      prompt,
      points,
      content: fields.content,
      created_by: user?.id ?? null,
    })
    .select("id")
    .single();
  if (error || !question) return { ok: false, message: "You don't have permission to add questions here." };

  const { data: last } = await lms
    .from("assessment_items")
    .select("position")
    .eq("assessment_id", assessmentId)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();

  const [{ error: keyError }, { error: itemError }] = await Promise.all([
    lms.from("question_keys").insert({ question_id: question.id, institution_id: assessment.institution_id, answer: fields.key }),
    lms.from("assessment_items").insert({
      institution_id: assessment.institution_id,
      assessment_id: assessmentId,
      question_id: question.id,
      position: (last?.position ?? -1) + 1,
    }),
  ]);
  if (keyError || itemError) {
    // Don't leave a half-made question behind.
    await lms.from("questions").delete().eq("id", question.id);
    return { ok: false, message: "Couldn't save the question." };
  }

  refresh(courseId, assessmentId);
  return { ok: true, message: "Question added." };
}

export async function removeQuestion(formData: FormData) {
  const parsed = z
    .object({ courseId: uuid, assessmentId: uuid, itemId: uuid, questionId: uuid })
    .safeParse({
      courseId: formData.get("courseId"),
      assessmentId: formData.get("assessmentId"),
      itemId: formData.get("itemId"),
      questionId: formData.get("questionId"),
    });
  if (!parsed.success) return;
  const { lms } = await lmsClient();
  await lms.from("assessment_items").delete().eq("id", parsed.data.itemId).eq("assessment_id", parsed.data.assessmentId);
  // Delete the question itself too; this fails harmlessly (and keeps it) if
  // students have already answered it, so past results stay intact.
  await lms.from("questions").delete().eq("id", parsed.data.questionId);
  refresh(parsed.data.courseId, parsed.data.assessmentId);
}
