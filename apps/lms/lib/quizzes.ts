import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  gradePoints,
  isAutoGraded,
  shuffle,
  type AnswerKey,
  type Option,
  type Response,
} from "@/lib/grading";

// Quiz flow. Students may read only published assessments and their own
// attempts (RLS), and may not write attempts at all. So every step first
// checks access with the student's own client, then uses the service-role
// client for the parts RLS deliberately keeps from students: reading
// questions, creating attempts and recording scores. Answer keys are read
// only inside this file and never returned to callers.

/** Submissions are accepted this long after the time limit, for slow networks. */
export const GRACE_SECONDS = 120;

export type Assessment = {
  id: string;
  institution_id: string;
  course_id: string;
  title: string;
  instructions: string | null;
  time_limit_minutes: number | null;
  max_attempts: number;
  shuffle_questions: boolean;
  shuffle_options: boolean;
  pass_mark: number | null;
  opens_at: string | null;
  closes_at: string | null;
  is_published: boolean;
};

export type Attempt = {
  id: string;
  assessment_id: string;
  course_id: string;
  student_id: string;
  attempt_number: number;
  status: "in_progress" | "submitted" | "graded";
  question_order: string[];
  started_at: string;
  submitted_at: string | null;
  score: number | null;
  max_score: number | null;
};

/** A question as shown to a student: no answer key. */
export type StudentQuestion = {
  id: string;
  type: string;
  prompt: string;
  points: number;
  options: Option[];
};

const ASSESSMENT_COLUMNS =
  "id, institution_id, course_id, title, instructions, time_limit_minutes, max_attempts, shuffle_questions, shuffle_options, pass_mark, opens_at, closes_at, is_published";
const ATTEMPT_COLUMNS =
  "id, assessment_id, course_id, student_id, attempt_number, status, question_order, started_at, submitted_at, score, max_score";

export function windowState(a: Pick<Assessment, "opens_at" | "closes_at">, now = Date.now()) {
  if (a.opens_at && Date.parse(a.opens_at) > now) return "not_open" as const;
  if (a.closes_at && Date.parse(a.closes_at) <= now) return "closed" as const;
  return "open" as const;
}

/** When an in-progress attempt must be handed in (null = no limit). */
export function attemptDeadline(attempt: Pick<Attempt, "started_at">, assessment: Assessment): number | null {
  const limits: number[] = [];
  if (assessment.time_limit_minutes) {
    limits.push(Date.parse(attempt.started_at) + assessment.time_limit_minutes * 60_000);
  }
  if (assessment.closes_at) limits.push(Date.parse(assessment.closes_at));
  return limits.length ? Math.min(...limits) : null;
}

async function signedIn() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
}

/** The assessment plus the signed-in user's attempts, if they may see it. */
export async function loadAssessmentForUser(assessmentId: string) {
  const { supabase, user } = await signedIn();
  if (!user) return null;
  const lms = supabase.schema("lms");

  const { data: assessment } = await lms.from("assessments").select(ASSESSMENT_COLUMNS).eq("id", assessmentId).maybeSingle();
  if (!assessment) return null;

  const [{ data: attempts }, { data: canManage }, { count: questionCount }] = await Promise.all([
    lms
      .from("attempts")
      .select(ATTEMPT_COLUMNS)
      .eq("assessment_id", assessmentId)
      .eq("student_id", user.id)
      .order("attempt_number"),
    lms.rpc("can_manage_course", { p_course_id: assessment.course_id }),
    createAdminClient()
      .schema("lms")
      .from("assessment_items")
      .select("id", { count: "exact", head: true })
      .eq("assessment_id", assessmentId),
  ]);

  return {
    user,
    assessment: assessment as Assessment,
    attempts: (attempts ?? []) as Attempt[],
    canManage: Boolean(canManage),
    questionCount: questionCount ?? 0,
  };
}

type StartResult = { ok: true; attemptId: string } | { ok: false; message: string };

/** Resumes the open attempt, or starts a new one if the rules allow it. */
export async function startAttempt(assessmentId: string): Promise<StartResult> {
  const loaded = await loadAssessmentForUser(assessmentId);
  if (!loaded) return { ok: false, message: "Quiz not found." };
  const { user, assessment, attempts, questionCount } = loaded;

  const open = attempts.find((a) => a.status === "in_progress");
  if (open) return { ok: true, attemptId: open.id };

  if (!assessment.is_published) return { ok: false, message: "This quiz isn't published yet." };
  const state = windowState(assessment);
  if (state === "not_open") return { ok: false, message: "This quiz hasn't opened yet." };
  if (state === "closed") return { ok: false, message: "This quiz has closed." };
  if (attempts.length >= assessment.max_attempts) return { ok: false, message: "You've used all your attempts." };
  if (questionCount === 0) return { ok: false, message: "This quiz has no questions yet." };

  // Students must be registered for the course (managers can try their own quizzes).
  const { supabase } = await signedIn();
  const { data: canView } = await supabase.schema("lms").rpc("can_view_course", { p_course_id: assessment.course_id });
  if (!canView) return { ok: false, message: "You're not enrolled in this course." };

  const admin = createAdminClient().schema("lms");
  const { data: items } = await admin
    .from("assessment_items")
    .select("question_id, position")
    .eq("assessment_id", assessmentId)
    .order("position");
  const ids = (items ?? []).map((i) => i.question_id as string);
  const order = assessment.shuffle_questions ? shuffle(ids) : ids;

  const { data: attempt, error } = await admin
    .from("attempts")
    .insert({
      institution_id: assessment.institution_id,
      assessment_id: assessment.id,
      course_id: assessment.course_id,
      student_id: user.id,
      attempt_number: attempts.length + 1,
      question_order: order,
    })
    .select("id")
    .single();
  // A unique-constraint error means a second tab started one at the same moment.
  if (error || !attempt) return { ok: false, message: "Couldn't start the quiz. Please try again." };
  return { ok: true, attemptId: attempt.id as string };
}

/** An attempt that belongs to the signed-in user, with its questions (no keys). */
export async function loadAttemptForUser(attemptId: string) {
  const { supabase, user } = await signedIn();
  if (!user) return null;
  const lms = supabase.schema("lms");

  // RLS returns only the user's own attempts (or all, for course managers).
  const { data: attempt } = await lms.from("attempts").select(ATTEMPT_COLUMNS).eq("id", attemptId).maybeSingle();
  if (!attempt || attempt.student_id !== user.id) return null;
  const { data: assessment } = await lms
    .from("assessments")
    .select(ASSESSMENT_COLUMNS)
    .eq("id", attempt.assessment_id)
    .maybeSingle();
  if (!assessment) return null;

  const admin = createAdminClient().schema("lms");
  const order = attempt.question_order as string[];
  const [{ data: questions }, { data: items }, { data: answers }] = await Promise.all([
    admin.from("questions").select("id, type, prompt, points, content").in("id", order),
    admin.from("assessment_items").select("question_id, points_override").eq("assessment_id", attempt.assessment_id),
    lms.from("attempt_answers").select("question_id, response, score").eq("attempt_id", attemptId),
  ]);

  const overrides = new Map((items ?? []).map((i) => [i.question_id as string, i.points_override as number | null]));
  const byId = new Map((questions ?? []).map((q) => [q.id as string, q]));
  const shuffleOptions = (assessment as Assessment).shuffle_options;

  const studentQuestions: StudentQuestion[] = order.flatMap((id) => {
    const q = byId.get(id);
    if (!q) return [];
    const options = ((q.content as { options?: Option[] })?.options ?? []) as Option[];
    return [
      {
        id,
        type: q.type as string,
        prompt: q.prompt as string,
        points: Number(overrides.get(id) ?? q.points),
        // Stable per attempt: seeded from the attempt and question ids.
        options: shuffleOptions ? shuffle(options, seededRandom(`${attemptId}:${id}`)) : options,
      },
    ];
  });

  return {
    attempt: attempt as Attempt,
    assessment: assessment as Assessment,
    questions: studentQuestions,
    answers: new Map(
      (answers ?? []).map((a) => [a.question_id as string, { response: a.response as Response, score: a.score as number | null }])
    ),
  };
}

type SubmitResult = { ok: true } | { ok: false; message: string };

/** Grades and records an attempt. Runs once; later submits are ignored. */
export async function submitAttempt(attemptId: string, responses: Record<string, Response>): Promise<SubmitResult> {
  const loaded = await loadAttemptForUser(attemptId);
  if (!loaded) return { ok: false, message: "Attempt not found." };
  const { attempt, assessment } = loaded;
  if (attempt.status !== "in_progress") return { ok: true };

  const deadline = attemptDeadline(attempt, assessment);
  const late = deadline !== null && Date.now() > deadline + GRACE_SECONDS * 1000;

  const admin = createAdminClient().schema("lms");
  const order = attempt.question_order;
  const [{ data: questions }, { data: keys }, { data: items }] = await Promise.all([
    admin.from("questions").select("id, type, points").in("id", order),
    admin.from("question_keys").select("question_id, answer").in("question_id", order),
    admin.from("assessment_items").select("question_id, points_override").eq("assessment_id", attempt.assessment_id),
  ]);
  const keyById = new Map((keys ?? []).map((k) => [k.question_id as string, k.answer as AnswerKey]));
  const overrides = new Map((items ?? []).map((i) => [i.question_id as string, i.points_override as number | null]));

  let score = 0;
  let maxScore = 0;
  let needsManualGrading = false;
  const rows = (questions ?? []).map((q) => {
    const id = q.id as string;
    const points = Number(overrides.get(id) ?? q.points);
    maxScore += points;
    // A submission after the deadline (plus grace) counts as blank.
    const response = late ? null : responses[id] ?? null;
    const key = keyById.get(id);
    let earned: number | null = null;
    if (isAutoGraded(q.type as string) && key) {
      earned = gradePoints(q.type as Parameters<typeof gradePoints>[0], key, response, points);
      score += earned;
    } else {
      needsManualGrading = true;
    }
    return {
      institution_id: assessment.institution_id,
      attempt_id: attempt.id,
      question_id: id,
      response,
      score: earned,
      graded_at: earned === null ? null : new Date().toISOString(),
    };
  });

  const { error: answersError } = await admin
    .from("attempt_answers")
    .upsert(rows, { onConflict: "attempt_id,question_id" });
  if (answersError) return { ok: false, message: "Couldn't save your answers. Please try again." };

  // Only an attempt still in progress is closed, so a double submit can't re-score it.
  const { error } = await admin
    .from("attempts")
    .update({
      status: needsManualGrading ? "submitted" : "graded",
      submitted_at: new Date().toISOString(),
      score: Math.round(score * 100) / 100,
      max_score: Math.round(maxScore * 100) / 100,
    })
    .eq("id", attempt.id)
    .eq("status", "in_progress");
  if (error) return { ok: false, message: "Couldn't submit. Please try again." };
  return { ok: true };
}

/** Small deterministic PRNG so option order stays the same on reload. */
function seededRandom(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
