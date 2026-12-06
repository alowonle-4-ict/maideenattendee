import "server-only";

import { certificateCode, certificateProgress, type QuizResult } from "@/lib/certificate-utils";
import { env } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type Certificate = {
  code: string;
  student_name: string;
  course_code: string;
  course_title: string;
  institution_name: string;
  issued_at: string;
  revoked_at: string | null;
};

const CERT_COLUMNS = "code, student_name, course_code, course_title, institution_name, issued_at, revoked_at";

export function verifyUrl(code: string) {
  return `${env.lmsUrl.replace(/\/$/, "")}/verify/${code}`;
}

/**
 * Where the signed-in student stands on a course's certificate. Reads run as
 * the student, so RLS limits them to published content and their own work.
 */
export async function certificateStatus(supabase: Supabase, courseId: string, userId: string) {
  const lms = supabase.schema("lms");
  const [{ data: settings }, { data: lessons }, { data: progress }, { data: quizzes }, { data: attempts }, { data: existing }, { data: lockedRows }] =
    await Promise.all([
      lms.from("course_settings").select("certificate_enabled").eq("course_id", courseId).maybeSingle(),
      lms.from("lessons").select("id, is_published, available_from").eq("course_id", courseId),
      lms.from("lesson_progress").select("lesson_id, completed_at").eq("course_id", courseId).eq("student_id", userId),
      lms.from("assessments").select("id, title, pass_mark, is_published").eq("course_id", courseId),
      lms
        .from("attempts")
        .select("assessment_id, status, score, max_score")
        .eq("course_id", courseId)
        .eq("student_id", userId)
        .eq("status", "graded"),
      lms.from("certificates").select(CERT_COLUMNS).eq("course_id", courseId).eq("student_id", userId).maybeSingle(),
      // Lessons still locked by a prerequisite are hidden but still required.
      lms.rpc("locked_lessons", { p_course_ids: [courseId] }),
    ]);

  const now = Date.now();
  const lessonIds = (lessons ?? [])
    .filter((l) => l.is_published && (!l.available_from || Date.parse(l.available_from as string) <= now))
    .map((l) => l.id as string)
    .concat(((lockedRows ?? []) as { id: string }[]).map((l) => l.id));
  const completed = new Set((progress ?? []).filter((p) => p.completed_at).map((p) => p.lesson_id as string));

  const best = new Map<string, number>();
  for (const a of attempts ?? []) {
    if (a.score === null || !a.max_score) continue;
    const pct = (Number(a.score) / Number(a.max_score)) * 100;
    best.set(a.assessment_id as string, Math.max(best.get(a.assessment_id as string) ?? 0, pct));
  }
  const quizResults: QuizResult[] = (quizzes ?? [])
    .filter((q) => q.is_published)
    .map((q) => ({
      quizId: q.id as string,
      title: q.title as string,
      passMark: q.pass_mark === null ? null : Number(q.pass_mark),
      bestPercent: best.has(q.id as string) ? best.get(q.id as string)! : null,
    }));

  return {
    enabled: Boolean(settings?.certificate_enabled),
    progress: certificateProgress(lessonIds, completed, quizResults),
    certificate: (existing as Certificate | null) ?? null,
  };
}

type IssueResult = { ok: true; certificate: Certificate } | { ok: false; message: string };

/**
 * Issues the certificate if the student qualifies (or returns the one they
 * already have). Only the server can create certificates.
 */
export async function issueCertificate(supabase: Supabase, courseId: string, userId: string): Promise<IssueResult> {
  const status = await certificateStatus(supabase, courseId, userId);
  if (status.certificate) {
    return status.certificate.revoked_at
      ? { ok: false, message: "Your certificate for this course was revoked. Contact your lecturer." }
      : { ok: true, certificate: status.certificate };
  }
  if (!status.enabled) return { ok: false, message: "This course doesn't award certificates." };
  if (!status.progress.eligible) return { ok: false, message: status.progress.missing.join(". ") };

  // Only students registered for the course get certificates (not lecturers trying it out).
  const { data: registration } = await supabase
    .from("course_registrations")
    .select("id")
    .eq("course_id", courseId)
    .eq("student_id", userId)
    .eq("status", "registered")
    .maybeSingle();
  if (!registration) return { ok: false, message: "Only students registered for this course can get its certificate." };

  const admin = createAdminClient();
  const [{ data: course }, { data: profile }] = await Promise.all([
    admin.from("courses").select("code, title, institution_id, institution:institutions(name)").eq("id", courseId).maybeSingle(),
    admin.from("profiles").select("full_name").eq("id", userId).maybeSingle(),
  ]);
  if (!course || !profile) return { ok: false, message: "Couldn't load the course details." };
  const institution = course.institution as unknown as { name: string } | null;

  // Retry on the (very unlikely) chance of a code collision.
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data, error } = await admin
      .schema("lms")
      .from("certificates")
      .insert({
        institution_id: course.institution_id,
        course_id: courseId,
        student_id: userId,
        code: certificateCode(),
        student_name: profile.full_name,
        course_code: course.code,
        course_title: course.title,
        institution_name: institution?.name ?? "",
      })
      .select(CERT_COLUMNS)
      .single();
    if (data) return { ok: true, certificate: data as Certificate };
    // Another tab issued it at the same moment: return that one.
    if (error?.message.includes("certificates_course_id_student_id_key")) {
      const again = await certificateStatus(supabase, courseId, userId);
      if (again.certificate) return { ok: true, certificate: again.certificate };
    }
  }
  return { ok: false, message: "Couldn't issue the certificate. Please try again." };
}
