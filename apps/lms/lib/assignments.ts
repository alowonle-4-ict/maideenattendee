import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

// Everyone enrolled in a course alongside their submission for one
// assignment, for course staff. Callers must check canManage first; names
// are read with the service role because TAs may not be able to read
// student profiles under MaideenAttendee's rules.

export type SubmissionRow = {
  studentId: string;
  name: string;
  matric: string | null;
  submission: {
    id: string;
    status: "submitted" | "graded";
    submittedAt: string;
    isLate: boolean;
    score: number | null;
    fileCount: number;
  } | null;
};

export async function loadSubmissionOverview(courseId: string, assignmentId: string): Promise<SubmissionRow[]> {
  const admin = createAdminClient();
  const [{ data: registrations }, { data: submissions }] = await Promise.all([
    admin.from("course_registrations").select("student_id").eq("course_id", courseId).eq("status", "registered"),
    admin
      .schema("lms")
      .from("assignment_submissions")
      .select("id, student_id, status, submitted_at, is_late, score, assignment_files(count)")
      .eq("assignment_id", assignmentId)
      .eq("course_id", courseId),
  ]);
  const ids = [...new Set([...(registrations ?? []).map((r) => r.student_id as string), ...(submissions ?? []).map((s) => s.student_id as string)])];
  if (!ids.length) return [];
  const { data: profiles } = await admin.from("profiles").select("id, full_name, matric_number").in("id", ids);
  const profile = new Map((profiles ?? []).map((p) => [p.id as string, p]));
  const byStudent = new Map((submissions ?? []).map((s) => [s.student_id as string, s]));

  return ids
    .map((id): SubmissionRow => {
      const p = profile.get(id);
      const s = byStudent.get(id);
      return {
        studentId: id,
        name: (p?.full_name as string | undefined) ?? "Unknown student",
        matric: (p?.matric_number as string | null | undefined) ?? null,
        submission: s
          ? {
              id: s.id as string,
              status: s.status as "submitted" | "graded",
              submittedAt: s.submitted_at as string,
              isLate: s.is_late as boolean,
              score: s.score === null ? null : Number(s.score),
              fileCount: (s.assignment_files as unknown as { count: number }[])?.[0]?.count ?? 0,
            }
          : null,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export const whenFormat = new Intl.DateTimeFormat("en-NG", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Africa/Lagos",
});
