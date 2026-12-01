import Link from "next/link";
import { AlertTriangle, ArrowLeft, ScanLine } from "lucide-react";

import { EmptyState, PageHeader } from "@/components/dashboard/page-header";
import { SessionForm } from "@/components/lecturer/session-form";
import { Button } from "@/components/ui/button";
import { requireInstitution } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

type CourseRow = {
  id: string;
  code: string;
  title: string;
  course_lecturers: { lecturer: { full_name: string } | null }[] | null;
};

export default async function AdminNewAttendancePage() {
  const { institutionId } = await requireInstitution();
  const supabase = await createClient();

  const { data } = await supabase
    .from("courses")
    .select(
      "id, code, title, course_lecturers(lecturer:profiles!course_lecturers_lecturer_id_fkey(full_name))"
    )
    .eq("institution_id", institutionId)
    .order("code");

  const all = (data ?? []) as unknown as CourseRow[];
  // A session is credited to the course's lecturer, so the course needs one assigned.
  const withLecturer = all.filter((course) => (course.course_lecturers ?? []).length > 0);
  const withoutLecturer = all.filter((course) => (course.course_lecturers ?? []).length === 0);

  const ids = withLecturer.map((course) => course.id);
  const { data: registrations } = ids.length
    ? await supabase
        .from("course_registrations")
        .select("course_id")
        .in("course_id", ids)
        .eq("status", "registered")
    : { data: [] as { course_id: string }[] };

  const counts = new Map<string, number>();
  (registrations ?? []).forEach((row) => counts.set(row.course_id, (counts.get(row.course_id) ?? 0) + 1));

  return (
    <div className="page-shell max-w-3xl">
      <Button asChild variant="ghost" size="sm" className="mb-3 -ml-2">
        <Link href="/admin/attendance">
          <ArrowLeft /> Attendance sessions
        </Link>
      </Button>
      <PageHeader
        eyebrow="New attendance"
        title="Start attendance"
        description="Open attendance for any course in your institution and scan students' QR codes yourself. The class is recorded under the course's lecturer, and every scan records that you took it."
      />

      {all.length === 0 ? (
        <EmptyState icon={ScanLine} title="No courses yet" description="Create a course and register students before starting attendance." />
      ) : withLecturer.length === 0 ? (
        <EmptyState
          icon={ScanLine}
          title="No course has a lecturer yet"
          description="Assign a lecturer to a course first. Attendance sessions are recorded under the course's lecturer."
          action={
            <Button asChild variant="outline">
              <Link href="/admin/assignments">Assign lecturers</Link>
            </Button>
          }
        />
      ) : (
        <>
          {withoutLecturer.length > 0 && (
            <div className="mb-5 flex items-start gap-3 rounded-xl border border-warning/40 bg-warning/10 p-4 text-sm text-warning">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>
                {withoutLecturer.map((course) => course.code).join(", ")}{" "}
                {withoutLecturer.length === 1 ? "has" : "have"} no lecturer assigned and{" "}
                {withoutLecturer.length === 1 ? "is" : "are"} not listed.{" "}
                <Link href="/admin/assignments" className="font-medium underline">
                  Assign lecturers
                </Link>
              </p>
            </div>
          )}
          <div className="rounded-xl border bg-card p-6 shadow-card">
            <SessionForm
              scanPath="/admin/attendance/:id/scan"
              courses={withLecturer.map((course) => {
                const lecturers = (course.course_lecturers ?? [])
                  .map((row) => row.lecturer?.full_name)
                  .filter(Boolean)
                  .join(", ");
                return {
                  id: course.id,
                  label: `${course.code} — ${course.title}${lecturers ? ` (${lecturers})` : ""}`,
                  students: counts.get(course.id) ?? 0,
                };
              })}
            />
          </div>
        </>
      )}
    </div>
  );
}
