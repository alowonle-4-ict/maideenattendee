import "server-only";

import { CODE_LANGUAGES, isCodeLanguage, MAX_SOURCE_BYTES, type CodeLanguage } from "@/lib/code-languages";
import { runTests, type CaseResult, type CodingProblem, type TestCase } from "@/lib/coding-runner";
import { isJudgeConfigured } from "@/lib/judge0";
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
  /** Coding questions only: what the student may see (never hidden tests). */
  coding?: {
    languages: CodeLanguage[];
    starter: Partial<Record<CodeLanguage, string>>;
    samples: { input: string; expected: string }[];
  };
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
    lms.from("attempt_answers").select("question_id, response, score, feedback").eq("attempt_id", attemptId),
  ]);

  const overrides = new Map((items ?? []).map((i) => [i.question_id as string, i.points_override as number | null]));
  const byId = new Map((questions ?? []).map((q) => [q.id as string, q]));
  const shuffleOptions = (assessment as Assessment).shuffle_options;

  // Coding questions: languages, starter code and sample tests only.
  const codingIds = (questions ?? []).filter((q) => q.type === "coding").map((q) => q.id as string);
  const codingById = new Map<string, NonNullable<StudentQuestion["coding"]>>();
  if (codingIds.length) {
    const [{ data: problems }, { data: samples }] = await Promise.all([
      admin.from("coding_problems").select("question_id, languages, starter_code").in("question_id", codingIds),
      admin
        .from("test_cases")
        .select("question_id, input, expected_output, position")
        .in("question_id", codingIds)
        .eq("is_sample", true)
        .order("position"),
    ]);
    for (const p of problems ?? []) {
      const languages = ((p.languages as string[]) ?? []).filter(isCodeLanguage);
      const starter: Partial<Record<CodeLanguage, string>> = {};
      for (const lang of languages) {
        starter[lang] = (p.starter_code as Record<string, string>)?.[lang] ?? CODE_LANGUAGES[lang].starter;
      }
      codingById.set(p.question_id as string, {
        languages,
        starter,
        samples: (samples ?? [])
          .filter((t) => t.question_id === p.question_id)
          .map((t) => ({ input: t.input as string, expected: t.expected_output as string })),
      });
    }
  }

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
        ...(codingById.has(id) ? { coding: codingById.get(id) } : {}),
      },
    ];
  });

  return {
    attempt: attempt as Attempt,
    assessment: assessment as Assessment,
    questions: studentQuestions,
    answers: new Map(
      (answers ?? []).map((a) => [
        a.question_id as string,
        { response: a.response as Response, score: a.score as number | null, feedback: a.feedback as string | null },
      ])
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

  // Coding answers are marked by running every test on the Judge0 server.
  const codingScores = new Map<string, { fraction: number; results: CaseResult[]; language: CodeLanguage; source: string }>();
  if (!late && isJudgeConfigured()) {
    for (const q of (questions ?? []).filter((q) => q.type === "coding")) {
      const r = responses[q.id as string] as { code?: string; language?: string } | undefined;
      if (!r?.code?.trim() || !r.language || !isCodeLanguage(r.language)) continue;
      const loadedTests = await loadCodingTests(admin, q.id as string);
      if (!loadedTests || !loadedTests.languages.includes(r.language)) continue;
      const { results, fraction } = await runTests(loadedTests.problem, loadedTests.cases, r.language, r.code);
      // A runner outage leaves the answer for manual marking instead of scoring 0.
      if (results.some((x) => x.status === "error")) continue;
      codingScores.set(q.id as string, { fraction, results, language: r.language, source: r.code });
    }
  }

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
    const coded = codingScores.get(id);
    if (isAutoGraded(q.type as string) && key) {
      earned = gradePoints(q.type as Parameters<typeof gradePoints>[0], key, response, points);
      score += earned;
    } else if (q.type === "essay" && (late || !(response as { text?: string } | null)?.text?.trim())) {
      earned = 0;
    } else if (q.type === "coding" && (coded || late || !(response as { code?: string } | null)?.code?.trim())) {
      // Blank or late coding answers score 0; run ones score by tests passed.
      earned = coded ? Math.round(coded.fraction * points * 100) / 100 : 0;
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

  const { data: savedAnswers, error: answersError } = await admin
    .from("attempt_answers")
    .upsert(rows, { onConflict: "attempt_id,question_id" })
    .select("id, question_id");
  if (answersError) return { ok: false, message: "Couldn't save your answers. Please try again." };

  // Keep each marked program and its per-test results for the lecturer.
  if (codingScores.size) {
    const answerIdByQuestion = new Map((savedAnswers ?? []).map((a) => [a.question_id as string, a.id as string]));
    await admin.from("code_submissions").insert(
      [...codingScores].map(([questionId, c]) => ({
        institution_id: assessment.institution_id,
        course_id: assessment.course_id,
        question_id: questionId,
        student_id: attempt.student_id,
        attempt_answer_id: answerIdByQuestion.get(questionId) ?? null,
        kind: "submit",
        language: c.language,
        source: c.source,
        status: "completed",
        score: rows.find((r) => r.question_id === questionId)?.score ?? null,
        results: c.results,
        completed_at: new Date().toISOString(),
      }))
    );
  }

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

type AdminLms = ReturnType<ReturnType<typeof createAdminClient>["schema"]>;

async function loadCodingTests(admin: AdminLms, questionId: string) {
  const [{ data: problem }, { data: cases }] = await Promise.all([
    admin
      .from("coding_problems")
      .select("languages, time_limit_ms, memory_limit_kb, compare_mode, float_tolerance")
      .eq("question_id", questionId)
      .maybeSingle(),
    admin.from("test_cases").select("id, input, expected_output, is_sample, weight").eq("question_id", questionId).order("position"),
  ]);
  if (!problem || !cases?.length) return null;
  return {
    languages: (problem.languages as string[]).filter(isCodeLanguage),
    problem: problem as unknown as CodingProblem,
    cases: cases as unknown as TestCase[],
  };
}

type RunSamplesResult = { ok: true; results: CaseResult[] } | { ok: false; message: string };

/** Runs a student's code against a coding question's sample tests only. */
export async function runSampleTests(
  attemptId: string,
  questionId: string,
  language: string,
  source: string
): Promise<RunSamplesResult> {
  if (!isJudgeConfigured()) return { ok: false, message: "The code runner isn't set up yet. Your code is still saved when you submit." };
  if (!isCodeLanguage(language)) return { ok: false, message: "Choose a language." };
  if (!source.trim()) return { ok: false, message: "Write some code first." };
  if (Buffer.byteLength(source, "utf8") > MAX_SOURCE_BYTES) return { ok: false, message: "Your code is too long." };

  const loaded = await loadAttemptForUser(attemptId);
  if (!loaded || loaded.attempt.status !== "in_progress") return { ok: false, message: "This attempt is closed." };
  if (!loaded.attempt.question_order.includes(questionId)) return { ok: false, message: "Question not found." };
  const deadline = attemptDeadline(loaded.attempt, loaded.assessment);
  if (deadline !== null && Date.now() > deadline) return { ok: false, message: "Time is up." };

  // Simple rate limit: 10 runs per minute per student.
  const admin = createAdminClient().schema("lms");
  const { count } = await admin
    .from("code_submissions")
    .select("id", { count: "exact", head: true })
    .eq("student_id", loaded.attempt.student_id)
    .eq("kind", "run")
    .gte("created_at", new Date(Date.now() - 60_000).toISOString());
  if ((count ?? 0) >= 10) return { ok: false, message: "Too many runs. Wait a minute and try again." };

  const tests = await loadCodingTests(admin, questionId);
  if (!tests || !tests.languages.includes(language)) return { ok: false, message: "That language isn't allowed here." };
  const samples = tests.cases.filter((c) => c.is_sample);
  const { results } = await runTests(tests.problem, samples, language, source);

  await admin.from("code_submissions").insert({
    institution_id: loaded.assessment.institution_id,
    course_id: loaded.assessment.course_id,
    question_id: questionId,
    student_id: loaded.attempt.student_id,
    kind: "run",
    language,
    source,
    status: "completed",
    results,
    completed_at: new Date().toISOString(),
  });
  return { ok: true, results };
}

/**
 * Re-runs every test for one coding answer and stores the new mark. The
 * caller must already have checked the user manages the course.
 */
export async function remarkCodingAnswer(attemptId: string, questionId: string, markerId: string) {
  if (!isJudgeConfigured()) return { ok: false as const, message: "The code runner isn't set up." };
  const admin = createAdminClient().schema("lms");
  const [{ data: answer }, { data: attempt }, { data: item }, { data: question }] = await Promise.all([
    admin.from("attempt_answers").select("id, response").eq("attempt_id", attemptId).eq("question_id", questionId).maybeSingle(),
    admin.from("attempts").select("id, institution_id, course_id, student_id, assessment_id").eq("id", attemptId).maybeSingle(),
    admin.from("assessment_items").select("points_override, assessment_id").eq("question_id", questionId).limit(1).maybeSingle(),
    admin.from("questions").select("points").eq("id", questionId).maybeSingle(),
  ]);
  const r = answer?.response as { code?: string; language?: string } | null;
  if (!answer || !attempt || !question || !r?.code?.trim() || !r.language || !isCodeLanguage(r.language)) {
    return { ok: false as const, message: "There's no code to run for this answer." };
  }
  const tests = await loadCodingTests(admin, questionId);
  if (!tests) return { ok: false as const, message: "This question has no tests." };
  const { results, fraction } = await runTests(tests.problem, tests.cases, r.language, r.code);
  if (results.some((x) => x.status === "error")) return { ok: false as const, message: "The code runner didn't respond. Try again." };

  const points = Number(item?.points_override ?? question.points);
  const score = Math.round(fraction * points * 100) / 100;
  await Promise.all([
    admin.from("attempt_answers").update({ score, graded_by: markerId, graded_at: new Date().toISOString() }).eq("id", answer.id),
    admin.from("code_submissions").insert({
      institution_id: attempt.institution_id,
      course_id: attempt.course_id,
      question_id: questionId,
      student_id: attempt.student_id,
      attempt_answer_id: answer.id,
      kind: "submit",
      language: r.language,
      source: r.code,
      status: "completed",
      score,
      results,
      completed_at: new Date().toISOString(),
    }),
  ]);
  return { ok: true as const, score };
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
