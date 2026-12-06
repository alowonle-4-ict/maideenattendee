import "server-only";

import { loadGradebook } from "@/lib/gradebook";
import { needsAttention, type Attention, type ProgressStudent } from "@/lib/progress-report-calc";
import { loadRoster } from "@/lib/roster";
import { createAdminClient } from "@/lib/supabase/admin";

// The Progress report: students needing attention plus how far the class
// has got through each lesson. Uses the service role (via the roster and
// gradebook loaders too), so callers must check the user manages the
// course first; every query is limited to this one course.

export type LessonReach = { id: string; title: string; section: string; completed: number };
export type ProgressReport = {
  studentCount: number;
  activeThisWeek: number;
  averageProgress: number;
  attention: Attention[];
  lessons: LessonReach[];
};

const WEEK = 7 * 24 * 60 * 60 * 1000;

export async function loadProgressReport(courseId: string, now = Date.now()): Promise<ProgressReport> {
  const admin = createAdminClient();
  const lms = admin.schema("lms");

  const [roster, book, { data: lessonRows }, { data: completions }, { data: submissions }] = await Promise.all([
    loadRoster(courseId),
    loadGradebook(courseId),
    lms
      .from("lessons")
      .select("id, title, position, section:sections(title, position)")
      .eq("course_id", courseId)
      .eq("is_published", true),
    lms.from("lesson_progress").select("lesson_id, student_id").eq("course_id", courseId).not("completed_at", "is", null),
    lms.from("assignment_submissions").select("student_id, submitted_at").eq("course_id", courseId),
  ]);

  // Handing in an assignment counts as activity too.
  const lastSubmission = new Map<string, string>();
  for (const s of submissions ?? []) {
    const id = s.student_id as string;
    const at = s.submitted_at as string;
    if (!lastSubmission.get(id) || at > lastSubmission.get(id)!) lastSubmission.set(id, at);
  }
  const grades = new Map(book.students.map((s) => [s.id, s]));
  const titles = new Map(book.items.map((i) => [i.id, i.title]));

  const students: ProgressStudent[] = roster.map((r) => {
    const g = grades.get(r.studentId)?.grade;
    const submitted = lastSubmission.get(r.studentId) ?? null;
    const lastActivity = [r.lastActivity, submitted].filter((x): x is string => Boolean(x)).sort().at(-1) ?? null;
    return {
      id: r.studentId,
      name: r.name,
      matric: r.matric,
      email: r.email,
      enrolledAt: r.enrolledAt,
      lessonCount: r.lessonCount,
      progressPercent: r.progressPercent,
      lastActivity,
      missedTitles: g ? Object.entries(g.cells).filter(([, c]) => c.state === "missing").map(([id]) => titles.get(id) ?? "Untitled") : [],
      total: g?.total ?? null,
      letter: g?.letter ?? null,
    };
  });

  // Count completions by enrolled students only.
  const enrolled = new Set(roster.map((r) => r.studentId));
  const completedBy = new Map<string, number>();
  for (const c of completions ?? []) {
    if (!enrolled.has(c.student_id as string)) continue;
    completedBy.set(c.lesson_id as string, (completedBy.get(c.lesson_id as string) ?? 0) + 1);
  }
  type Row = { id: string; title: string; position: number; section: { title: string; position: number } | null };
  const lessons = ((lessonRows ?? []) as unknown as Row[])
    .sort((a, b) => (a.section?.position ?? 0) - (b.section?.position ?? 0) || a.position - b.position)
    .map((l) => ({ id: l.id, title: l.title, section: l.section?.title ?? "", completed: completedBy.get(l.id) ?? 0 }));

  return {
    studentCount: students.length,
    activeThisWeek: students.filter((s) => s.lastActivity && now - Date.parse(s.lastActivity) < WEEK).length,
    averageProgress: students.length ? Math.round(students.reduce((n, s) => n + s.progressPercent, 0) / students.length) : 0,
    attention: needsAttention(students, now),
    lessons,
  };
}
