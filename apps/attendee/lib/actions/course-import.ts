"use server";

import { randomBytes } from "crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import type { ActionState } from "@/lib/actions/admin";
import { requireAuth, type AuthContext } from "@/lib/auth";
import {
  COURSE_CODE_KEYS,
  courseKey,
  enrolStudents,
  loadLecturerCourses,
  perCourseSummary,
  splitCourseCodes,
  type EnrolCourse,
  type EnrolEntry,
} from "@/lib/enrolment";
import { pickValue, readTabularFile, type ImportRow } from "@/lib/import-parse";
import { provisionUser, temporaryEmail } from "@/lib/provisioning";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const MATRIC_KEYS = ["matric_no", "matric_number", "matric", "matricno", "matriculation_number"];
const NAME_KEYS = ["full_name", "name", "student_name", "fullname"];
const PASSWORD_KEYS = ["password", "temporary_password", "pass_word"];

const MAX_ROWS = 1000;
const MAX_FILE_BYTES = 3 * 1024 * 1024;

function fail(message: string): ActionState {
  return { ok: false, message };
}

async function studentCapacity(institutionId: string) {
  const admin = createAdminClient();
  const [{ data: subscription }, { data: settings }] = await Promise.all([
    admin
      .from("subscriptions")
      .select("status, plan:subscription_plans(max_students, name)")
      .eq("institution_id", institutionId)
      .in("status", ["trialing", "active", "past_due"])
      .maybeSingle(),
    admin
      .from("institution_settings")
      .select("max_students_override")
      .eq("institution_id", institutionId)
      .maybeSingle(),
  ]);

  const plan = subscription?.plan as unknown as { max_students: number; name: string } | null;
  const limit = settings?.max_students_override ?? plan?.max_students ?? null;
  if (limit == null) return { limit: null, count: 0, planName: plan?.name ?? null };

  const { count } = await admin
    .from("user_roles")
    .select("*", { count: "exact", head: true })
    .eq("institution_id", institutionId)
    .eq("role", "student");

  return { limit, count: count ?? 0, planName: plan?.name ?? null };
}

/** Upload students into one course, from that course's page. A Course Code column, if present, is honoured. */
export async function importCourseStudentsAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const ctx = await requireAuth(["lecturer"]);
  const parsed = z
    .object({ course_id: z.string().uuid("Choose a valid course.") })
    .safeParse({ course_id: formData.get("course_id") });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Choose a valid course.");
  return runLecturerImport(ctx, formData, parsed.data.course_id);
}

/** Upload students into any of the lecturer's own courses, chosen per row by the Course Code column. */
export async function importLecturerStudentsAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const ctx = await requireAuth(["lecturer"]);
  return runLecturerImport(ctx, formData, null);
}

async function runLecturerImport(
  ctx: AuthContext,
  formData: FormData,
  defaultCourseId: string | null
): Promise<ActionState> {
  if (!ctx.institutionId) return fail("Your account is not linked to an institution.");
  const institutionId = ctx.institutionId;

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return fail("Choose an Excel or CSV file to import.");
  }
  if (file.size > MAX_FILE_BYTES) {
    return fail("File is too large. Maximum size is 3 MB.");
  }

  // Course codes are resolved only against this lecturer's own assignments, read with
  // their own session. Another lecturer's course with the same code can never match.
  const supabase = await createClient();
  const myCourses = await loadLecturerCourses(supabase, ctx.user.id, institutionId);
  if (myCourses.size === 0) {
    return fail("You have no assigned courses yet. Create or get assigned to a course before importing students.");
  }

  let defaultCourse: EnrolCourse | null = null;
  if (defaultCourseId) {
    defaultCourse = Array.from(myCourses.values()).find((course) => course.id === defaultCourseId) ?? null;
    if (!defaultCourse) {
      return fail("You are not assigned to this course. Imports are limited to your assigned courses.");
    }
  }

  let records: ImportRow[] = [];
  try {
    records = await readTabularFile(file);
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Could not read the file.");
  }

  records = records.filter((record) =>
    Boolean(
      pickValue(record, MATRIC_KEYS) ||
        pickValue(record, NAME_KEYS) ||
        pickValue(record, PASSWORD_KEYS) ||
        pickValue(record, COURSE_CODE_KEYS)
    )
  );

  if (records.length === 0) {
    return fail(
      `No rows found. The first sheet needs the columns: Matric No, Full Name, Password${
        defaultCourse ? "" : ", Course Code"
      }.`
    );
  }
  if (records.length > MAX_ROWS) {
    return fail(`Import up to ${MAX_ROWS} rows at a time.`);
  }
  if (!records.some((record) => pickValue(record, MATRIC_KEYS))) {
    return fail("The file needs a Matric No column.");
  }
  if (!records.some((record) => pickValue(record, NAME_KEYS))) {
    return fail("The file needs a Full Name column.");
  }
  if (!defaultCourse && !records.some((record) => pickValue(record, COURSE_CODE_KEYS))) {
    return fail("The file needs a Course Code column so each student can be enrolled in one of your courses.");
  }

  const admin = createAdminClient();

  const [{ data: institution }, { data: profiles }, { data: studentRoles }] = await Promise.all([
    admin.from("institutions").select("slug").eq("id", institutionId).maybeSingle(),
    admin
      .from("profiles")
      .select("id, full_name, email, matric_number, is_active")
      .eq("institution_id", institutionId)
      .not("matric_number", "is", null),
    admin
      .from("user_roles")
      .select("user_id")
      .eq("institution_id", institutionId)
      .eq("role", "student"),
  ]);

  const studentIds = new Set((studentRoles ?? []).map((row) => row.user_id as string));
  const profileByMatric = new Map<string, { id: string; is_active: boolean }>();
  const existingEmails = new Set<string>();

  (profiles ?? []).forEach((profile) => {
    const matric = String(profile.matric_number ?? "").trim().toLowerCase();
    if (!matric) return;
    existingEmails.add(String(profile.email ?? "").toLowerCase());
    if (!studentIds.has(profile.id as string)) return;
    if (!profileByMatric.has(matric)) {
      profileByMatric.set(matric, {
        id: profile.id as string,
        is_active: profile.is_active !== false,
      });
    }
  });

  const uniqueMatrics = new Set<string>();
  records.forEach((record) => {
    const matric = pickValue(record, MATRIC_KEYS).toLowerCase();
    if (matric) uniqueMatrics.add(matric);
  });
  const newAccountCount = Array.from(uniqueMatrics).filter(
    (matric) => !profileByMatric.has(matric)
  ).length;

  const capacity = await studentCapacity(institutionId);
  if (capacity.limit != null && newAccountCount > Math.max(capacity.limit - capacity.count, 0)) {
    const remaining = Math.max(capacity.limit - capacity.count, 0);
    return fail(
      `This import creates ${newAccountCount} new student account${
        newAccountCount === 1 ? "" : "s"
      }, but ${capacity.planName ?? "your plan"} only allows ${remaining} more. Upgrade the plan or split the file. Existing students do not count toward the limit.`
    );
  }

  const credentials: { name: string; matric: string; email: string; password: string }[] = [];
  const errors: string[] = [];
  const entries: EnrolEntry[] = [];
  let created = 0;

  for (let index = 0; index < records.length; index += 1) {
    const record = records[index];
    const label = `Row ${index + 2}`;
    const fullName = pickValue(record, NAME_KEYS);
    const matric = pickValue(record, MATRIC_KEYS);
    const password = pickValue(record, PASSWORD_KEYS);
    const courseCell = pickValue(record, COURSE_CODE_KEYS);

    if (!matric) {
      errors.push(`${label}: Matric No is required.`);
      continue;
    }
    if (!fullName) {
      errors.push(`${label}: Full Name is required.`);
      continue;
    }
    if (matric.length > 50) {
      errors.push(`${label}: Matric No must be 50 characters or fewer.`);
      continue;
    }
    if (!/[a-z0-9]/i.test(matric)) {
      errors.push(`${label}: Matric No must contain letters or numbers.`);
      continue;
    }
    if (fullName.length > 160) {
      errors.push(`${label}: Full Name must be 160 characters or fewer.`);
      continue;
    }

    const targets: EnrolCourse[] = [];
    if (courseCell) {
      for (const code of splitCourseCodes(courseCell)) {
        const course = myCourses.get(courseKey(code));
        if (course) targets.push(course);
        else errors.push(`${label}: ${code} is not one of your courses, so ${matric} was not enrolled in it.`);
      }
    } else if (defaultCourse) {
      targets.push(defaultCourse);
    } else {
      errors.push(`${label}: Course Code is required.`);
      continue;
    }
    if (targets.length === 0) continue;

    // The same student may appear on several rows, one per course.
    const matricKey = matric.toLowerCase();
    const existing = profileByMatric.get(matricKey);
    let studentId: string;

    if (existing) {
      if (!existing.is_active) {
        errors.push(`${label}: ${matric} belongs to a deactivated account. Ask an administrator to reactivate it.`);
        continue;
      }
      studentId = existing.id;
    } else {
      if (password.length < 8) {
        errors.push(`${label}: Password must be at least 8 characters for a new student account.`);
        continue;
      }
      if (password.length > 72) {
        errors.push(`${label}: Password must be 72 characters or fewer.`);
        continue;
      }

      const email = temporaryEmail(institution?.slug ?? "institution", matric);
      if (existingEmails.has(email.toLowerCase())) {
        errors.push(`${label}: The generated sign-in email ${email} is already in use.`);
        continue;
      }

      try {
        studentId = await provisionUser({
          email,
          password,
          fullName,
          institutionId,
          role: "student",
          extra: { matric_number: matric },
        });

        const { error: qrError } = await admin.from("student_qr_credentials").insert({
          institution_id: institutionId,
          student_id: studentId,
          token: randomBytes(24).toString("hex"),
        });

        if (qrError) {
          await admin.auth.admin.deleteUser(studentId).catch(() => undefined);
          errors.push(`${label}: Could not issue a QR credential (${qrError.message}).`);
          continue;
        }

        existingEmails.add(email.toLowerCase());
        profileByMatric.set(matricKey, { id: studentId, is_active: true });
        credentials.push({ name: fullName, matric, email, password });
        created += 1;
      } catch (error) {
        errors.push(
          `${label}: ${error instanceof Error ? error.message : "Could not create the student account."}`
        );
        continue;
      }
    }

    targets.forEach((course) => entries.push({ label, studentId, course }));
  }

  const enrolment = await enrolStudents(admin, institutionId, entries);
  errors.push(...enrolment.errors);
  const { enrolled, alreadyRegistered } = enrolment;
  const touchedCourses = Array.from(new Map(entries.map((entry) => [entry.course.id, entry.course])).values());

  try {
    await admin.from("audit_logs").insert({
      institution_id: institutionId,
      actor_id: ctx.user.id,
      actor_email: ctx.profile?.email ?? ctx.user.email,
      action: "course_students_imported",
      entity_type: "course",
      entity_id: defaultCourse?.id ?? (touchedCourses.length === 1 ? touchedCourses[0].id : null),
      metadata: {
        course_codes: touchedCourses.map((course) => course.code),
        created,
        enrolled,
        already_registered: alreadyRegistered,
        failed: errors.length,
      },
    });
  } catch {
    // Auditing must never block the import result.
  }

  touchedCourses.forEach((course) => revalidatePath(`/lecturer/courses/${course.id}`));
  revalidatePath("/lecturer/students");
  revalidatePath("/admin/students");
  revalidatePath("/admin/registrations");

  const singleCode = touchedCourses.length === 1 ? touchedCourses[0].code : defaultCourse?.code;
  const enrolledText =
    touchedCourses.length > 1
      ? `Made ${enrolled} course enrolment${enrolled === 1 ? "" : "s"}${
          enrolment.perCourse.size ? ` (${perCourseSummary(enrolment.perCourse)})` : ""
        }.`
      : `Enrolled ${enrolled} student${enrolled === 1 ? "" : "s"}${singleCode ? ` in ${singleCode}` : ""}.`;

  const message = `${enrolledText} ${
    created > 0 ? `${created} new account${created === 1 ? "" : "s"} created. ` : ""
  }${alreadyRegistered > 0 ? `${alreadyRegistered} already registered. ` : ""}${
    errors.length > 0 ? `${errors.length} problem${errors.length === 1 ? "" : "s"} found.` : ""
  }`.trim();

  return {
    ok: enrolled > 0 || (alreadyRegistered > 0 && errors.length === 0),
    message,
    data: {
      enrolled,
      created,
      alreadyRegistered,
      failed: errors.length,
      credentials,
      errors: errors.slice(0, 40),
    },
  };
}
