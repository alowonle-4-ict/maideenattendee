import "server-only";

import { dueSoon, type DueCandidate, type DueItem, type DueProgress } from "@/lib/due-soon-calc";
import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/**
 * A student's upcoming and overdue work across the given courses. Reads go
 * through the student's own client, so RLS limits them to published work
 * in courses they're enrolled in, and to their own submissions.
 */
export async function loadDueSoon(
  supabase: Supabase,
  userId: string,
  courses: { id: string; code: string }[],
  now = Date.now(),
): Promise<DueItem[]> {
  if (!courses.length) return [];
  const ids = courses.map((c) => c.id);
  const code = new Map(courses.map((c) => [c.id, c.code]));
  const lms = supabase.schema("lms");

  const [{ data: assignments }, { data: quizzes }, { data: submissions }, { data: attempts }] = await Promise.all([
    lms.from("assignments").select("id, course_id, title, due_at, allow_late").in("course_id", ids).eq("is_published", true).not("due_at", "is", null),
    lms.from("assessments").select("id, course_id, title, opens_at, closes_at").in("course_id", ids).eq("is_published", true).not("closes_at", "is", null),
    lms.from("assignment_submissions").select("assignment_id").eq("student_id", userId).in("course_id", ids),
    lms.from("attempts").select("assessment_id, status").eq("student_id", userId).in("course_id", ids),
  ]);

  const candidates: DueCandidate[] = [
    ...(assignments ?? []).map((a) => ({
      id: a.id as string,
      kind: "assignment" as const,
      courseId: a.course_id as string,
      courseCode: code.get(a.course_id as string) ?? "",
      title: a.title as string,
      deadline: a.due_at as string,
      allowLate: Boolean(a.allow_late),
    })),
    ...(quizzes ?? []).map((q) => ({
      id: q.id as string,
      kind: "quiz" as const,
      courseId: q.course_id as string,
      courseCode: code.get(q.course_id as string) ?? "",
      title: q.title as string,
      deadline: q.closes_at as string,
      opensAt: (q.opens_at as string | null) ?? null,
    })),
  ];

  const progress = new Map<string, DueProgress>();
  for (const s of submissions ?? []) progress.set(s.assignment_id as string, "done");
  for (const a of attempts ?? []) {
    const id = a.assessment_id as string;
    if (a.status !== "in_progress") progress.set(id, "done");
    else if (!progress.has(id)) progress.set(id, "in_progress");
  }
  return dueSoon(candidates, progress, now);
}
