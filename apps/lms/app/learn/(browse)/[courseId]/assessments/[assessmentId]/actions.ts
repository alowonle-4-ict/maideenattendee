"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import type { Response } from "@/lib/grading";
import { runSampleTests, startAttempt, submitAttempt } from "@/lib/quizzes";

export async function startQuiz(formData: FormData) {
  const parsed = z
    .object({ courseId: z.string().uuid(), assessmentId: z.string().uuid() })
    .safeParse({ courseId: formData.get("courseId"), assessmentId: formData.get("assessmentId") });
  if (!parsed.success) return;
  const { courseId, assessmentId } = parsed.data;

  const result = await startAttempt(assessmentId);
  if (!result.ok) {
    redirect(`/learn/${courseId}/assessments/${assessmentId}?error=${encodeURIComponent(result.message)}`);
  }
  redirect(`/learn/${courseId}/assessments/${assessmentId}/attempts/${result.attemptId}`);
}

// Responses are checked again in the grader; this only bounds their shape and size.
const responseSchema = z.record(
  z.string().uuid(),
  z.union([
    z.object({ choice: z.string().max(20) }),
    z.object({ choices: z.array(z.string().max(20)).max(26) }),
    z.object({ value: z.union([z.boolean(), z.number()]) }),
    z.object({ text: z.string().max(10000) }),
    z.object({ code: z.string().max(65536), language: z.string().max(20) }),
  ])
);

export async function submitQuiz(attemptId: string, responses: Record<string, Response>) {
  const parsedId = z.string().uuid().safeParse(attemptId);
  const parsed = responseSchema.safeParse(responses);
  if (!parsedId.success || !parsed.success) return { ok: false as const, message: "Your answers couldn't be read." };
  return submitAttempt(parsedId.data, parsed.data);
}

export async function runSamples(attemptId: string, questionId: string, language: string, source: string) {
  const ids = z.object({ attemptId: z.string().uuid(), questionId: z.string().uuid() }).safeParse({ attemptId, questionId });
  if (!ids.success || typeof source !== "string" || typeof language !== "string") {
    return { ok: false as const, message: "Couldn't run that." };
  }
  return runSampleTests(attemptId, questionId, language, source);
}
