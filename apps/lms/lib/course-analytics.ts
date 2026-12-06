import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

import {
  assignmentStats,
  lessonFunnel,
  quizStats,
  weeklyCounts,
  type AssignmentStat,
  type FunnelStep,
  type QuizStat,
  type WeekCount,
} from "./course-analytics-calc.ts";

// Course analytics for staff. Uses the service role, so callers must check
// the user manages the course first; every query is limited to this course
// and to students registered for it.

export const WEEKS = 12;

export type CourseAnalytics = {
  students: number;
  averageCompletion: number;
  enrolments: WeekCount[];
  completions: WeekCount[];
  funnel: FunnelStep[];
  quizzes: QuizStat[];
  assignments: AssignmentStat[];
};

export async function loadCourseAnalytics(courseId: string, now = Date.now()): Promise<CourseAnalytics> {
  const admin = createAdminClient();
  const lms = admin.schema("lms");
  const [{ data: regs }, { data: lessonRows }, { data: progress }, { data: quizRows }, { data: attemptRows }, { data: assignmentRows }, { data: submissionRows }] =
    await Promise.all([
      admin.from("course_registrations").select("student_id, registered_at").eq("course_id", courseId).eq("status", "registered"),
      lms.from("lessons").select("id, title, position, section:sections(title, position)").eq("course_id", courseId).eq("is_published", true),
      lms.from("lesson_progress").select("lesson_id, student_id, completed_at").eq("course_id", courseId).not("completed_at", "is", null),
      lms.from("assessments").select("id, title, pass_mark, created_at").eq("course_id", courseId).eq("is_published", true).order("created_at"),
      lms.from("attempts").select("assessment_id, student_id, score, max_score").eq("course_id", courseId).in("status", ["submitted", "graded"]),
      lms.from("assignments").select("id, title, max_points, due_at, created_at").eq("course_id", courseId).eq("is_published", true).order("created_at"),
      lms.from("assignment_submissions").select("assignment_id, student_id, is_late, score").eq("course_id", courseId),
    ]);

  const registered = new Set((regs ?? []).map((r) => r.student_id as string));
  const students = registered.size;
  const mine = <T extends { student_id: unknown }>(rows: T[] | null) => (rows ?? []).filter((r) => registered.has(r.student_id as string));

  type LessonRow = { id: string; title: string; position: number; section: { title: string; position: number } | null };
  const lessons = ((lessonRows ?? []) as unknown as LessonRow[])
    .sort((a, b) => (a.section?.position ?? 0) - (b.section?.position ?? 0) || a.position - b.position)
    .map((l) => ({ id: l.id, title: l.title, section: l.section?.title ?? "" }));
  const lessonIds = new Set(lessons.map((l) => l.id));
  const completed = mine(progress).filter((p) => lessonIds.has(p.lesson_id as string));
  const completedBy = new Map<string, number>();
  for (const p of completed) completedBy.set(p.lesson_id as string, (completedBy.get(p.lesson_id as string) ?? 0) + 1);

  return {
    students,
    averageCompletion: students && lessons.length ? Math.round((completed.length / (students * lessons.length)) * 100) : 0,
    enrolments: weeklyCounts((regs ?? []).map((r) => r.registered_at as string), WEEKS, now),
    completions: weeklyCounts(completed.map((p) => p.completed_at as string), WEEKS, now),
    funnel: lessonFunnel(lessons, completedBy, students),
    quizzes: quizStats(
      (quizRows ?? []).map((q) => ({ id: q.id as string, title: q.title as string, passMark: q.pass_mark === null ? null : Number(q.pass_mark) })),
      mine(attemptRows).map((a) => ({
        assessmentId: a.assessment_id as string,
        studentId: a.student_id as string,
        score: a.score === null ? null : Number(a.score),
        maxScore: a.max_score === null ? null : Number(a.max_score),
      })),
      students,
    ),
    assignments: assignmentStats(
      (assignmentRows ?? []).map((a) => ({ id: a.id as string, title: a.title as string, maxPoints: Number(a.max_points), dueAt: a.due_at as string | null })),
      mine(submissionRows).map((s) => ({ assignmentId: s.assignment_id as string, isLate: s.is_late as boolean, score: s.score === null ? null : Number(s.score) })),
      students,
    ),
  };
}
