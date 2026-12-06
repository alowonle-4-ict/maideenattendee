import "server-only";

import type { AnswerKey, Option } from "@/lib/grading";
import type { ExportQuestion } from "@/lib/quiz-export";
import { createClient } from "@/lib/supabase/server";

// A quiz with its questions and answer keys, for course managers only:
// checks can_manage_course, then reads as the signed-in user (lms RLS lets
// managers read keys). Returns null for anyone else.
export async function loadQuizForExport(courseId: string, assessmentId: string) {
  const supabase = await createClient();
  const lms = supabase.schema("lms");
  const [{ data: canManage }, { data: course }, { data: assessment }] = await Promise.all([
    lms.rpc("can_manage_course", { p_course_id: courseId }),
    supabase.from("courses").select("id, code, title").eq("id", courseId).maybeSingle(),
    lms
      .from("assessments")
      .select("id, title, instructions, time_limit_minutes")
      .eq("id", assessmentId)
      .eq("course_id", courseId)
      .maybeSingle(),
  ]);
  if (!canManage || !course || !assessment) return null;

  const { data: items } = await lms
    .from("assessment_items")
    .select("position, points_override, question:questions(type, prompt, points, content, question_keys(answer))")
    .eq("assessment_id", assessmentId)
    .order("position");

  type Row = {
    points_override: number | null;
    question: {
      type: string;
      prompt: string;
      points: number;
      content: { options?: Option[] };
      question_keys: { answer: AnswerKey } | { answer: AnswerKey }[] | null;
    } | null;
  };
  const questions: ExportQuestion[] = ((items ?? []) as unknown as Row[]).flatMap((item) => {
    const q = item.question;
    if (!q) return [];
    const keyRow = Array.isArray(q.question_keys) ? q.question_keys[0] : q.question_keys;
    return [{
      type: q.type,
      prompt: q.prompt,
      points: Number(item.points_override ?? q.points),
      options: q.content?.options ?? [],
      key: keyRow?.answer ?? null,
    }];
  });

  return {
    course: { code: course.code as string, title: course.title as string },
    assessment: {
      title: assessment.title as string,
      instructions: (assessment.instructions as string | null) ?? null,
      timeLimit: (assessment.time_limit_minutes as number | null) ?? null,
    },
    questions,
  };
}
