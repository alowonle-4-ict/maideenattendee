import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

/** Header names accepted for the course code column in student uploads. */
export const COURSE_CODE_KEYS = ["course_code", "course_codes", "course", "courses"];

export interface EnrolCourse {
  id: string;
  code: string;
  academicSessionId: string | null;
}

export interface EnrolEntry {
  label: string;
  studentId: string;
  course: EnrolCourse;
}

export interface EnrolResult {
  enrolled: number;
  alreadyRegistered: number;
  errors: string[];
  /** Enrolments made per course code, in first-seen order. */
  perCourse: Map<string, number>;
}

type CourseRow = {
  id: string;
  code: string;
  institution_id?: string;
  semester: { academic_session_id: string | null } | null;
};

/** "csc 101" and "CSC101" refer to the same course. */
export function courseKey(code: string) {
  return code.replace(/\s+/g, "").toUpperCase();
}

/** One cell may list several courses: "CSC101, CSC102". */
export function splitCourseCodes(value: string) {
  return value
    .split(/[,;\n]+/)
    .map((code) => code.trim())
    .filter(Boolean);
}

async function buildCourseMap(
  client: SupabaseClient,
  institutionId: string,
  rows: CourseRow[]
): Promise<Map<string, EnrolCourse>> {
  let currentSessionId: string | null = null;
  if (rows.some((row) => !row.semester?.academic_session_id)) {
    const { data } = await client
      .from("academic_sessions")
      .select("id")
      .eq("institution_id", institutionId)
      .eq("is_current", true)
      .maybeSingle();
    currentSessionId = (data?.id as string | undefined) ?? null;
  }

  const map = new Map<string, EnrolCourse>();
  rows.forEach((row) => {
    map.set(courseKey(row.code), {
      id: row.id,
      code: row.code,
      academicSessionId: row.semester?.academic_session_id ?? currentSessionId,
    });
  });
  return map;
}

/**
 * Courses this lecturer is assigned to in their own institution, keyed by course code.
 * Pass the lecturer's own (RLS) client: the lookup is limited to their assignments, so a
 * course with the same code that belongs to another lecturer or institution never matches.
 */
export async function loadLecturerCourses(
  client: SupabaseClient,
  lecturerId: string,
  institutionId: string
) {
  const { data } = await client
    .from("course_lecturers")
    .select("course:courses(id, code, institution_id, semester:semesters(academic_session_id))")
    .eq("lecturer_id", lecturerId)
    .eq("institution_id", institutionId);

  const rows = (data ?? [])
    .map((row) => row.course as unknown as CourseRow | null)
    .filter((course): course is CourseRow => Boolean(course && course.institution_id === institutionId));

  return buildCourseMap(client, institutionId, rows);
}

/** Every course in the institution, keyed by course code (for institution admins). */
export async function loadInstitutionCourses(client: SupabaseClient, institutionId: string) {
  const { data } = await client
    .from("courses")
    .select("id, code, semester:semesters(academic_session_id)")
    .eq("institution_id", institutionId);

  return buildCourseMap(client, institutionId, (data ?? []) as unknown as CourseRow[]);
}

/**
 * Registers each student in each course. A student already registered is counted, not
 * duplicated; a dropped registration for the same academic session is reactivated.
 */
export async function enrolStudents(
  admin: SupabaseClient,
  institutionId: string,
  entries: EnrolEntry[]
): Promise<EnrolResult> {
  const result: EnrolResult = { enrolled: 0, alreadyRegistered: 0, errors: [], perCourse: new Map() };

  const unique = new Map<string, EnrolEntry>();
  entries.forEach((entry) => {
    const key = `${entry.course.id}:${entry.studentId}`;
    if (!unique.has(key)) unique.set(key, entry);
  });
  const list = Array.from(unique.values());
  if (list.length === 0) return result;

  const count = (code: string, by = 1) => {
    result.enrolled += by;
    result.perCourse.set(code, (result.perCourse.get(code) ?? 0) + by);
  };

  const courseIds = Array.from(new Set(list.map((entry) => entry.course.id)));
  const { data: existing } = await admin
    .from("course_registrations")
    .select("id, course_id, student_id, status, academic_session_id")
    .eq("institution_id", institutionId)
    .in("course_id", courseIds);

  type Existing = {
    id: string;
    course_id: string;
    student_id: string;
    status: string;
    academic_session_id: string | null;
  };
  const byPair = new Map<string, Existing[]>();
  ((existing ?? []) as Existing[]).forEach((row) => {
    const key = `${row.course_id}:${row.student_id}`;
    const rows = byPair.get(key) ?? [];
    rows.push(row);
    byPair.set(key, rows);
  });

  const inserts: EnrolEntry[] = [];
  const reactivations: { entry: EnrolEntry; id: string }[] = [];

  list.forEach((entry) => {
    const rows = byPair.get(`${entry.course.id}:${entry.studentId}`) ?? [];
    if (rows.some((row) => row.status === "registered")) {
      result.alreadyRegistered += 1;
      return;
    }
    const dropped = rows.find(
      (row) => row.status === "dropped" && row.academic_session_id === entry.course.academicSessionId
    );
    if (dropped) reactivations.push({ entry, id: dropped.id });
    else inserts.push(entry);
  });

  for (const { entry, id } of reactivations) {
    const { error } = await admin
      .from("course_registrations")
      .update({ status: "registered", registered_at: new Date().toISOString() })
      .eq("id", id)
      .eq("institution_id", institutionId);
    if (error) {
      result.errors.push(`${entry.label}: could not re-register in ${entry.course.code} (${error.message}).`);
    } else {
      count(entry.course.code);
    }
  }

  const rowFor = (entry: EnrolEntry) => ({
    institution_id: institutionId,
    course_id: entry.course.id,
    student_id: entry.studentId,
    academic_session_id: entry.course.academicSessionId,
    status: "registered",
  });

  if (inserts.length > 0) {
    const { error } = await admin.from("course_registrations").insert(inserts.map(rowFor));
    if (!error) {
      inserts.forEach((entry) => count(entry.course.code));
    } else {
      for (const entry of inserts) {
        const { error: rowError } = await admin.from("course_registrations").insert(rowFor(entry));
        if (!rowError) {
          count(entry.course.code);
        } else if (rowError.code === "23505") {
          result.alreadyRegistered += 1;
        } else {
          result.errors.push(
            `${entry.label}: account ready but registration in ${entry.course.code} failed (${rowError.message}).`
          );
        }
      }
    }
  }

  return result;
}

export function perCourseSummary(perCourse: Map<string, number>) {
  return Array.from(perCourse.entries())
    .map(([code, total]) => `${code}: ${total}`)
    .join(", ");
}
