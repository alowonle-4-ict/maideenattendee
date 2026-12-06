import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

// Course roster with LMS progress, for the Students tab and its CSV export.
//
// Callers must check the signed-in user manages the course first (loadCourse
// → canManage). Reads then use the service role so TAs, who may not be able
// to read student profiles under MaideenAttendee's rules, get the same view,
// and every query is limited to this one course.

export type { RosterRow } from "./roster-csv";
import type { RosterRow } from "./roster-csv";

export async function loadRoster(courseId: string): Promise<RosterRow[]> {
  const admin = createAdminClient();
  const lms = admin.schema("lms");

  const [{ data: registrations }, { data: lessons }, { data: quizzes }] = await Promise.all([
    admin
      .from("course_registrations")
      .select("student_id, registered_at")
      .eq("course_id", courseId)
      .eq("status", "registered"),
    lms.from("lessons").select("id").eq("course_id", courseId).eq("is_published", true),
    lms.from("assessments").select("id").eq("course_id", courseId).eq("is_published", true),
  ]);
  const studentIds = (registrations ?? []).map((r) => r.student_id as string);
  if (!studentIds.length) return [];

  const lessonIds = new Set((lessons ?? []).map((l) => l.id as string));
  const quizIds = new Set((quizzes ?? []).map((q) => q.id as string));

  const [{ data: profiles }, { data: progress }, { data: attempts }, { data: certificates }] = await Promise.all([
    admin.from("profiles").select("id, full_name, matric_number, email").in("id", studentIds),
    lms
      .from("lesson_progress")
      .select("student_id, lesson_id, completed_at, updated_at")
      .eq("course_id", courseId)
      .in("student_id", studentIds),
    lms
      .from("attempts")
      .select("student_id, assessment_id, score, max_score, status, submitted_at")
      .eq("course_id", courseId)
      .neq("status", "in_progress")
      .in("student_id", studentIds),
    lms.from("certificates").select("student_id").eq("course_id", courseId).is("revoked_at", null),
  ]);

  const profile = new Map((profiles ?? []).map((p) => [p.id as string, p]));
  const completed = new Map<string, number>();
  const lastSeen = new Map<string, string>();
  const bump = (id: string, at: string | null | undefined) => {
    if (at && (!lastSeen.get(id) || at > lastSeen.get(id)!)) lastSeen.set(id, at);
  };
  for (const p of progress ?? []) {
    const id = p.student_id as string;
    if (p.completed_at && lessonIds.has(p.lesson_id as string)) completed.set(id, (completed.get(id) ?? 0) + 1);
    bump(id, p.updated_at as string | null);
  }

  // Best submitted attempt per quiz, as a percentage.
  const best = new Map<string, Map<string, number>>();
  for (const a of attempts ?? []) {
    const id = a.student_id as string;
    bump(id, a.submitted_at as string | null);
    if (!quizIds.has(a.assessment_id as string)) continue;
    const max = Number(a.max_score);
    const percent = max > 0 && a.score !== null ? (Number(a.score) / max) * 100 : 0;
    const perStudent = best.get(id) ?? new Map<string, number>();
    perStudent.set(a.assessment_id as string, Math.max(perStudent.get(a.assessment_id as string) ?? 0, percent));
    best.set(id, perStudent);
  }
  const certified = new Set((certificates ?? []).map((c) => c.student_id as string));

  return (registrations ?? [])
    .map((r): RosterRow => {
      const id = r.student_id as string;
      const p = profile.get(id);
      const done = completed.get(id) ?? 0;
      const scores = [...(best.get(id)?.values() ?? [])];
      return {
        studentId: id,
        name: (p?.full_name as string | undefined) ?? "Unknown student",
        matric: (p?.matric_number as string | null | undefined) ?? null,
        email: (p?.email as string | undefined) ?? "",
        enrolledAt: r.registered_at as string,
        lessonsCompleted: done,
        lessonCount: lessonIds.size,
        progressPercent: lessonIds.size ? Math.round((done / lessonIds.size) * 100) : 0,
        quizzesTaken: scores.length,
        quizCount: quizIds.size,
        quizAveragePercent: scores.length ? Math.round(scores.reduce((s, v) => s + v, 0) / scores.length) : null,
        lastActivity: lastSeen.get(id) ?? null,
        certificateIssued: certified.has(id),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}
