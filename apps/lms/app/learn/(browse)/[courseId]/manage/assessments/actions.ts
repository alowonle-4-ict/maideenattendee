"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { parseCodingFields } from "@/lib/coding-input";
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
      type: z.enum([...AUTO_GRADED_TYPES, "essay"]),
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

  // Essays are marked by hand; the optional guide is kept with the answer
  // keys, so only course managers can read it.
  const fields =
    type === "essay"
      ? ({ ok: true, content: {}, key: { guide: String(formData.get("guide") ?? "").trim().slice(0, 5000) } } as const)
      : parseQuestionFields(type, {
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

/**
 * Adds a coding question: the question, its coding problem (languages,
 * limits, comparison) and test cases. Runs as the signed-in user, so lms RLS
 * allows it only for course managers. Test cases are never shown to students
 * except the ones marked as samples.
 */
export async function addCodingQuestion(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = z
    .object({
      courseId: uuid,
      assessmentId: uuid,
      prompt: z.string().trim().min(1, "Describe the task.").max(10000),
      points: z.coerce.number().min(0.25, "Marks must be at least 0.25.").max(100),
    })
    .safeParse({
      courseId: formData.get("courseId"),
      assessmentId: formData.get("assessmentId"),
      prompt: formData.get("prompt"),
      points: formData.get("points"),
    });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the question." };
  const { courseId, assessmentId, prompt, points } = parsed.data;

  const inputs = formData.getAll("caseInput").map(String);
  const expected = formData.getAll("caseExpected").map(String);
  const hidden = new Set(formData.getAll("caseHidden").map(String));
  const coding = parseCodingFields({
    languages: formData.getAll("languages").map(String),
    starter: String(formData.get("starter") ?? ""),
    compareMode: String(formData.get("compareMode") ?? "trim"),
    tolerance: String(formData.get("tolerance") ?? ""),
    timeLimitMs: String(formData.get("timeLimitMs") ?? ""),
    cases: inputs.map((input, i) => ({ input, expected: expected[i] ?? "", hidden: hidden.has(String(i)) })),
  });
  if (!coding.ok) return { ok: false, message: coding.message };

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
      type: "coding",
      prompt,
      points,
      content: {},
      created_by: user?.id ?? null,
    })
    .select("id")
    .single();
  if (error || !question) return { ok: false, message: "You don't have permission to add questions here." };

  const cleanUp = async (message: string): Promise<FormState> => {
    await lms.from("questions").delete().eq("id", question.id);
    return { ok: false, message };
  };

  const { error: problemError } = await lms.from("coding_problems").insert({
    question_id: question.id,
    institution_id: assessment.institution_id,
    languages: coding.languages,
    starter_code: coding.starterCode,
    time_limit_ms: coding.timeLimitMs,
    compare_mode: coding.compareMode,
    float_tolerance: coding.floatTolerance,
  });
  if (problemError) return cleanUp("Couldn't save the coding settings.");

  const { error: casesError } = await lms.from("test_cases").insert(
    coding.cases.map((c, position) => ({
      institution_id: assessment.institution_id,
      question_id: question.id,
      input: c.input,
      expected_output: c.expected,
      is_sample: !c.hidden,
      position,
    }))
  );
  if (casesError) return cleanUp("Couldn't save the test cases.");

  const { data: last } = await lms
    .from("assessment_items")
    .select("position")
    .eq("assessment_id", assessmentId)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { error: itemError } = await lms.from("assessment_items").insert({
    institution_id: assessment.institution_id,
    assessment_id: assessmentId,
    question_id: question.id,
    position: (last?.position ?? -1) + 1,
  });
  if (itemError) return cleanUp("Couldn't add the question to the quiz.");

  refresh(courseId, assessmentId);
  return { ok: true, message: "Coding question added." };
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
