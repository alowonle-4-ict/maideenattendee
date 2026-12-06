import "server-only";

import { gradeStudent, type GradeItem, type ItemResult, type StudentGrade, type Weights } from "@/lib/gradebook-calc";
import { createAdminClient } from "@/lib/supabase/admin";

// Loads a course's gradebook: published quizzes and assignments, each
// student's results, and their grades. Uses the service role, so callers
// must check access first: course staff for the whole class, or the
// signed-in student for their own row only (pass onlyStudentId).

export type GradebookStudent = { id: string; name: string; matric: string | null; grade: StudentGrade };
export type Gradebook = {
  items: GradeItem[];
  weights: Weights;
  gradesVisible: boolean;
  students: GradebookStudent[];
};

export async function loadGradebook(courseId: string, onlyStudentId?: string): Promise<Gradebook> {
  const admin = createAdminClient();
  const lms = admin.schema("lms");

  let registrations = admin.from("course_registrations").select("student_id").eq("course_id", courseId).eq("status", "registered");
  if (onlyStudentId) registrations = registrations.eq("student_id", onlyStudentId);

  const [{ data: settings }, { data: quizzes }, { data: assignments }, { data: regs }] = await Promise.all([
    lms.from("course_settings").select("quiz_weight, assignment_weight, grades_visible").eq("course_id", courseId).maybeSingle(),
    lms.from("assessments").select("id, title, closes_at, created_at").eq("course_id", courseId).eq("is_published", true).order("created_at"),
    lms
      .from("assignments")
      .select("id, title, due_at, max_points, created_at")
      .eq("course_id", courseId)
      .eq("is_published", true)
      .order("due_at", { ascending: true, nullsFirst: false })
      .order("created_at"),
    registrations,
  ]);

  const items: GradeItem[] = [
    ...(quizzes ?? []).map((q) => ({ id: q.id as string, kind: "quiz" as const, title: q.title as string, deadline: (q.closes_at as string | null) ?? null })),
    ...(assignments ?? []).map((a) => ({ id: a.id as string, kind: "assignment" as const, title: a.title as string, deadline: (a.due_at as string | null) ?? null })),
  ];
  const weights: Weights = {
    quiz: Number(settings?.quiz_weight ?? 50),
    assignment: Number(settings?.assignment_weight ?? 50),
  };
  const studentIds = (regs ?? []).map((r) => r.student_id as string);
  if (!studentIds.length) return { items, weights, gradesVisible: settings?.grades_visible ?? true, students: [] };

  const quizIds = items.filter((i) => i.kind === "quiz").map((i) => i.id);
  const assignmentIds = items.filter((i) => i.kind === "assignment").map((i) => i.id);
  const maxPoints = new Map((assignments ?? []).map((a) => [a.id as string, Number(a.max_points)]));

  const [{ data: profiles }, { data: attempts }, { data: submissions }] = await Promise.all([
    admin.from("profiles").select("id, full_name, matric_number").in("id", studentIds),
    quizIds.length
      ? lms
          .from("attempts")
          .select("student_id, assessment_id, status, score, max_score")
          .in("assessment_id", quizIds)
          .in("student_id", studentIds)
          .neq("status", "in_progress")
      : Promise.resolve({ data: [] as { student_id: string; assessment_id: string; status: string; score: number | null; max_score: number | null }[] }),
    assignmentIds.length
      ? lms
          .from("assignment_submissions")
          .select("student_id, assignment_id, status, score, is_late")
          .in("assignment_id", assignmentIds)
          .in("student_id", studentIds)
      : Promise.resolve({ data: [] as { student_id: string; assignment_id: string; status: string; score: number | null; is_late: boolean }[] }),
  ]);

  // results[student][item]
  const results = new Map<string, Record<string, ItemResult>>();
  const resultFor = (studentId: string) => {
    let r = results.get(studentId);
    if (!r) results.set(studentId, (r = {}));
    return r;
  };

  // Quizzes: best marked attempt; "pending" if the only attempts await marking.
  for (const a of attempts ?? []) {
    const r = resultFor(a.student_id as string);
    const id = a.assessment_id as string;
    const current = r[id];
    if (a.status === "graded" && a.max_score && Number(a.max_score) > 0) {
      const percent = (Number(a.score ?? 0) / Number(a.max_score)) * 100;
      if (current?.state !== "marked" || percent > current.percent) r[id] = { state: "marked", percent };
    } else if (!current) {
      r[id] = { state: "pending" };
    }
  }
  for (const s of submissions ?? []) {
    const r = resultFor(s.student_id as string);
    const id = s.assignment_id as string;
    const max = maxPoints.get(id) ?? 0;
    r[id] =
      s.status === "graded" && s.score !== null && max > 0
        ? { state: "marked", percent: (Number(s.score) / max) * 100, late: Boolean(s.is_late) }
        : { state: "pending" };
  }

  const profile = new Map((profiles ?? []).map((p) => [p.id as string, p]));
  const now = Date.now();
  const students = studentIds
    .map((id) => {
      const p = profile.get(id);
      return {
        id,
        name: (p?.full_name as string | undefined) ?? "Unknown student",
        matric: (p?.matric_number as string | null | undefined) ?? null,
        grade: gradeStudent(items, results.get(id) ?? {}, weights, now),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  return { items, weights, gradesVisible: settings?.grades_visible ?? true, students };
}
