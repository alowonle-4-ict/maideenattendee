"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { attemptTotals, parseMarks } from "@/lib/marking";
import { suggestEssayMark } from "@/lib/ai-marking";
import { remarkCodingAnswer } from "@/lib/quizzes";
import { createClient } from "@/lib/supabase/server";

export type MarkState = { ok: boolean; message: string | null };

const uuid = z.string().uuid();

/** The signed-in user's client, if they manage the course. */
async function managerClient(courseId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: canManage } = await supabase.schema("lms").rpc("can_manage_course", { p_course_id: courseId });
  return canManage ? { supabase, user } : null;
}

function refresh(courseId: string, assessmentId: string, attemptId: string) {
  revalidatePath(`/learn/${courseId}/manage/assessments/${assessmentId}`);
  revalidatePath(`/learn/${courseId}/manage/assessments/${assessmentId}/marking`);
  revalidatePath(`/learn/${courseId}/manage/assessments/${assessmentId}/marking/${attemptId}`);
  revalidatePath(`/learn/${courseId}/assessments/${assessmentId}/attempts/${attemptId}`);
}

/**
 * Saves marks and feedback for an attempt, then recalculates its total.
 * Writes run as the signed-in user: lms RLS lets course managers update
 * attempt answers and attempts.
 */
export async function saveMarks(_prev: MarkState, formData: FormData): Promise<MarkState> {
  const ids = z
    .object({ courseId: uuid, assessmentId: uuid, attemptId: uuid, next: z.enum(["stay", "next"]) })
    .safeParse({
      courseId: formData.get("courseId"),
      assessmentId: formData.get("assessmentId"),
      attemptId: formData.get("attemptId"),
      next: formData.get("next") ?? "stay",
    });
  if (!ids.success) return { ok: false, message: "Something's missing. Reload and try again." };
  const { courseId, assessmentId, attemptId, next } = ids.data;

  const ctx = await managerClient(courseId);
  if (!ctx) return { ok: false, message: "You don't manage this course." };
  const lms = ctx.supabase.schema("lms");

  const questionIds = formData.getAll("questionId").map(String);
  const parsed = parseMarks(
    questionIds.map((questionId) => ({
      questionId,
      points: Number(formData.get(`points:${questionId}`)),
      score: String(formData.get(`score:${questionId}`) ?? ""),
      feedback: String(formData.get(`feedback:${questionId}`) ?? ""),
    }))
  );
  if (!parsed.ok) return { ok: false, message: parsed.message };

  // Only update what changed, so auto-marked answers keep their marker info.
  const { data: current } = await lms
    .from("attempt_answers")
    .select("id, question_id, score, feedback")
    .eq("attempt_id", attemptId);
  const byQuestion = new Map((current ?? []).map((a) => [a.question_id as string, a]));
  const now = new Date().toISOString();

  for (const mark of parsed.marks) {
    const existing = byQuestion.get(mark.questionId);
    if (!existing) continue;
    const scoreChanged = (existing.score === null ? null : Number(existing.score)) !== mark.score;
    const feedbackChanged = (existing.feedback ?? null) !== mark.feedback;
    if (!scoreChanged && !feedbackChanged) continue;
    const { error } = await lms
      .from("attempt_answers")
      .update({
        score: mark.score,
        feedback: mark.feedback,
        ...(scoreChanged ? { graded_by: ctx.user.id, graded_at: mark.score === null ? null : now } : {}),
      })
      .eq("id", existing.id);
    if (error) return { ok: false, message: "Couldn't save the marks." };
  }

  const { data: answers } = await lms.from("attempt_answers").select("score").eq("attempt_id", attemptId);
  const totals = attemptTotals((answers ?? []).map((a) => (a.score === null ? null : Number(a.score))));
  const { error } = await lms
    .from("attempts")
    .update({ score: totals.score, status: totals.complete ? "graded" : "submitted" })
    .eq("id", attemptId)
    .neq("status", "in_progress");
  if (error) return { ok: false, message: "Couldn't update the total." };

  refresh(courseId, assessmentId, attemptId);

  if (next === "next") {
    // Open the next attempt still waiting for marking, if any.
    const { data: waiting } = await lms
      .from("attempts")
      .select("id")
      .eq("assessment_id", assessmentId)
      .eq("status", "submitted")
      .neq("id", attemptId)
      .order("submitted_at")
      .limit(1)
      .maybeSingle();
    redirect(
      waiting
        ? `/learn/${courseId}/manage/assessments/${assessmentId}/marking/${waiting.id}`
        : `/learn/${courseId}/manage/assessments/${assessmentId}/marking?done=1`
    );
  }
  return {
    ok: true,
    message: totals.complete ? `Saved. Total ${totals.score}.` : "Saved. Some questions still need marks.",
  };
}

export async function rerunCodingTests(formData: FormData) {
  const parsed = z
    .object({ courseId: uuid, assessmentId: uuid, attemptId: uuid, questionId: uuid })
    .safeParse({
      courseId: formData.get("courseId"),
      assessmentId: formData.get("assessmentId"),
      attemptId: formData.get("attemptId"),
      questionId: formData.get("rerunQuestionId"),
    });
  if (!parsed.success) return;
  const ctx = await managerClient(parsed.data.courseId);
  if (!ctx) return;

  const result = await remarkCodingAnswer(parsed.data.attemptId, parsed.data.questionId, ctx.user.id);
  if (result.ok) {
    const lms = ctx.supabase.schema("lms");
    const { data: answers } = await lms.from("attempt_answers").select("score").eq("attempt_id", parsed.data.attemptId);
    const totals = attemptTotals((answers ?? []).map((a) => (a.score === null ? null : Number(a.score))));
    await lms
      .from("attempts")
      .update({ score: totals.score, status: totals.complete ? "graded" : "submitted" })
      .eq("id", parsed.data.attemptId)
      .neq("status", "in_progress");
  }
  refresh(parsed.data.courseId, parsed.data.assessmentId, parsed.data.attemptId);
}

/**
 * Asks Claude for a suggested mark and feedback on one essay answer. Returns
 * the suggestion only; nothing is saved until the lecturer presses Save.
 */
export async function suggestAiMark(courseId: string, attemptId: string, questionId: string) {
  const ids = z.object({ courseId: uuid, attemptId: uuid, questionId: uuid }).safeParse({ courseId, attemptId, questionId });
  if (!ids.success) return { ok: false as const, message: "Something's missing. Reload and try again." };
  const ctx = await managerClient(courseId);
  if (!ctx) return { ok: false as const, message: "You don't manage this course." };
  const lms = ctx.supabase.schema("lms");

  // Managers can read the question, its guide and the answer under lms RLS.
  const [{ data: answer }, { data: question }, { data: attempt }] = await Promise.all([
    lms.from("attempt_answers").select("response").eq("attempt_id", attemptId).eq("question_id", questionId).maybeSingle(),
    lms.from("questions").select("type, prompt, points, course_id, question_keys(answer)").eq("id", questionId).maybeSingle(),
    lms.from("attempts").select("assessment_id").eq("id", attemptId).maybeSingle(),
  ]);
  if (!question || question.course_id !== courseId || !attempt) return { ok: false as const, message: "Question not found." };
  if (question.type !== "essay") return { ok: false as const, message: "AI marking is only for essay questions." };

  const { data: item } = await lms
    .from("assessment_items")
    .select("points_override")
    .eq("assessment_id", attempt.assessment_id)
    .eq("question_id", questionId)
    .maybeSingle();
  const keys = question.question_keys as unknown as { answer: { guide?: string } } | { answer: { guide?: string } }[] | null;
  const guide = (Array.isArray(keys) ? keys[0] : keys)?.answer?.guide ?? null;
  const text = (answer?.response as { text?: string } | null)?.text ?? "";

  return suggestEssayMark({
    question: question.prompt as string,
    guide,
    maxPoints: Number(item?.points_override ?? question.points),
    answer: text,
  });
}
