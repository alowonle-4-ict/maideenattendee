// Migration test: `npm run db:test` from the repo root.
//
// Applies every migration in supabase/migrations (each in its own transaction,
// as `supabase db push` does) to an in-memory Postgres (PGlite, no Docker
// needed), then checks the lms schema's access rules and the live-attendance
// bridge by querying as different users, the way PostgREST does.
//
// supabase-stubs.sql stands in for what a Supabase project provides before
// migrations run (API roles, auth.users/auth.uid(), storage). It does not
// test Supabase's real auth service or API layer.
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

const here = dirname(fileURLToPath(import.meta.url));
const MIGRATIONS = join(here, "..", "migrations");
const db = new PGlite({ extensions: { pgcrypto } });

await db.exec(readFileSync(join(here, "supabase-stubs.sql"), "utf8"));

for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort()) {
  try {
    await db.exec(`begin;\n${readFileSync(join(MIGRATIONS, file), "utf8")}\ncommit;`);
    console.log(`applied  ${file}`);
  } catch (error) {
    console.log(`FAILED   ${file}\n  ${error.message}`);
    process.exit(1);
  }
}

// ---------------------------------------------------------------- seed data
const id = {};
for (const name of [
  "instA", "instB", "adminA", "lecturerA", "lecturerA2", "studentA", "studentA2", "studentLate", "lecturerB", "superAdmin",
  "courseA", "courseB", "attSession",
]) {
  id[name] = (await db.query("select gen_random_uuid() as v")).rows[0].v;
}

// Seed as the server would: the service-role claim lets provisioning set
// admin-managed profile fields (see protect_profile_fields).
await db.query("select set_config('request.jwt.claim.role', 'service_role', false)");

async function user(key, institution, role, extra = "") {
  await db.query("insert into auth.users (id, email) values ($1, $2)", [id[key], `${key}@test.local`]);
  await db.query(`update public.profiles set institution_id = $2 ${extra} where id = $1`, [id[key], institution]);
  await db.query("insert into public.user_roles (user_id, institution_id, role) values ($1, $2, $3)", [
    id[key], institution, role,
  ]);
}

await db.query("insert into public.institutions (id, name, slug, email, status) values ($1,'A','a','a@x','active'),($2,'B','b','b@x','active')", [id.instA, id.instB]);
await db.query("insert into public.institution_settings (institution_id) values ($1),($2)", [id.instA, id.instB]);
// Institution A uses the LMS; institution B uses MaideenAttendee only.
await db.query("insert into lms.institution_access (institution_id, lms_enabled, enabled_at) values ($1, true, now())", [id.instA]);
await db.query("insert into auth.users (id, email) values ($1, 'superAdmin@test.local')", [id.superAdmin]);
await db.query("insert into public.user_roles (user_id, institution_id, role) values ($1, null, 'super_admin')", [id.superAdmin]);
await user("adminA", id.instA, "institution_admin");
await user("lecturerA", id.instA, "lecturer");
await user("lecturerA2", id.instA, "lecturer");
await user("studentA", id.instA, "student", ", matric_number = 'A001'");
await user("studentA2", id.instA, "student", ", matric_number = 'A002'");
await user("studentLate", id.instA, "student", ", matric_number = 'A003'");
await user("lecturerB", id.instB, "lecturer");

await db.query("insert into public.courses (id, institution_id, code, title) values ($1,$2,'CSC101','Intro'),($3,$4,'CSC201','Other')", [id.courseA, id.instA, id.courseB, id.instB]);
await db.query("insert into public.course_lecturers (institution_id, course_id, lecturer_id) values ($1,$2,$3)", [id.instA, id.courseA, id.lecturerA]);
await db.query("insert into public.course_lecturers (institution_id, course_id, lecturer_id) values ($1,$2,$3)", [id.instB, id.courseB, id.lecturerB]);
await db.query("insert into public.course_registrations (institution_id, course_id, student_id) values ($1,$2,$3),($1,$2,$4)", [id.instA, id.courseA, id.studentA, id.studentLate]);
await db.query(
  `insert into public.attendance_sessions (id, institution_id, course_id, lecturer_id, title, class_date, opens_at, closes_at, status)
   values ($1,$2,$3,$4,'Live 1', current_date, now() - interval '10 minutes', now() + interval '1 hour', 'open')`,
  [id.attSession, id.instA, id.courseA, id.lecturerA]
);

const A = [id.instA, id.courseA];
await db.query("insert into lms.course_settings (course_id, institution_id, is_published) values ($2,$1,true)", A);
const section = (await db.query("insert into lms.sections (institution_id, course_id, title) values ($1,$2,'Week 1') returning id", A)).rows[0].id;
await db.query(
  `insert into lms.lessons (institution_id, course_id, section_id, kind, title, youtube_video_id, is_published, available_from) values
   ($1,$2,$3,'video','Published','dQw4w9WgXcQ',true,null),
   ($1,$2,$3,'video','Draft','dQw4w9WgXcQ',false,null),
   ($1,$2,$3,'article','Next week',null,true, now() + interval '7 days')`,
  [...A, section]
);
const lessonId = (await db.query("select id from lms.lessons where title='Published'")).rows[0].id;
const q = (await db.query("insert into lms.questions (institution_id, course_id, type, prompt) values ($1,$2,'coding','Sum two numbers') returning id", A)).rows[0].id;
await db.query("insert into lms.question_keys (question_id, institution_id, answer) values ($1,$2,'{\"x\":1}')", [q, id.instA]);
await db.query("insert into lms.coding_problems (question_id, institution_id, languages) values ($1,$2,'{python}')", [q, id.instA]);
await db.query("insert into lms.test_cases (institution_id, question_id, input, expected_output, is_sample) values ($1,$2,'1 2','3',true),($1,$2,'5 5','10',false)", [id.instA, q]);
const assessment = (await db.query("insert into lms.assessments (institution_id, course_id, title, is_published) values ($1,$2,'Quiz 1',true) returning id", A)).rows[0].id;
await db.query("insert into lms.assessments (institution_id, course_id, title, is_published) values ($1,$2,'Hidden quiz',false)", A);
await db.query("insert into lms.assessment_items (institution_id, assessment_id, question_id) values ($1,$2,$3)", [id.instA, assessment, q]);
const attempt = (await db.query("insert into lms.attempts (institution_id, assessment_id, course_id, student_id, attempt_number) values ($1,$2,$3,$4,1) returning id", [id.instA, assessment, id.courseA, id.studentA])).rows[0].id;
// An essay-style answer waiting for marking.
const answerId = (await db.query(
  "insert into lms.attempt_answers (institution_id, attempt_id, question_id, response) values ($1,$2,$3,'{\"text\":\"My answer\"}') returning id",
  [id.instA, attempt, q]
)).rows[0].id;
const live = (await db.query(
  "insert into lms.live_sessions (institution_id, course_id, provider, title, starts_at, duration_minutes, external_meeting_id, attendance_session_id) values ($1,$2,'zoom','Live 1', now(), 60, '123', $3) returning id",
  [...A, id.attSession]
)).rows[0].id;
await db.query("insert into lms.live_participants (institution_id, live_session_id, student_id, first_joined_at, total_seconds) values ($1,$2,$3, now() - interval '5 minutes', 3000)", [id.instA, live, id.studentA]);
await db.query("insert into lms.live_participants (institution_id, live_session_id, student_id, first_joined_at, total_seconds) values ($1,$2,$3, now(), 3000)", [id.instA, live, id.studentA2]);
// Joined 20 minutes after the session opened; the default late threshold is 15.
await db.query("insert into lms.live_participants (institution_id, live_session_id, student_id, first_joined_at, total_seconds) values ($1,$2,$3, now() + interval '10 minutes', 2400)", [id.instA, live, id.studentLate]);

await db.query("select set_config('request.jwt.claim.role', '', false)");

// ---------------------------------------------------------------- helpers
let passed = 0;
let failed = 0;
function check(label, ok, detail = "") {
  if (ok) passed += 1;
  else failed += 1;
  console.log(`${ok ? "  ok  " : "  FAIL"} ${label}${ok || !detail ? "" : `  (${detail})`}`);
}

// Run a query as a signed-in user (role authenticated + JWT sub), like PostgREST does.
async function as(userKey, sql, params = [], role = "authenticated") {
  await db.exec("begin");
  try {
    await db.query("select set_config('request.jwt.claim.sub', $1, true)", [userKey ? id[userKey] : ""]);
    await db.query("select set_config('request.jwt.claim.role', $1, true)", [role]);
    await db.exec(`set local role ${role}`);
    const result = await db.query(sql, params);
    await db.exec("commit");
    return { rows: result.rows, error: null };
  } catch (error) {
    await db.exec("rollback");
    return { rows: [], error: error.message };
  }
}
const count = async (userKey, table) => (await as(userKey, `select count(*)::int as n from ${table}`)).rows[0]?.n;

// ---------------------------------------------------------------- tests
console.log("\nregistered student (studentA)");
check("sees the course settings", (await count("studentA", "lms.course_settings")) === 1);
check("sees only published, available lessons", (await count("studentA", "lms.lessons")) === 1);
check("cannot read questions", (await count("studentA", "lms.questions")) === 0);
check("cannot read answer keys", (await count("studentA", "lms.question_keys")) === 0);
check("cannot read test cases", (await count("studentA", "lms.test_cases")) === 0);
check("cannot read coding problems", (await count("studentA", "lms.coding_problems")) === 0);
check("sees only published assessments", (await count("studentA", "lms.assessments")) === 1);
check("cannot read assessment items", (await count("studentA", "lms.assessment_items")) === 0);
let r = await as("studentA", "insert into lms.lesson_progress (student_id, lesson_id, institution_id, course_id, watched_seconds) values ($1,$2,$3,$4,30)", [id.studentA, lessonId, ...A]);
check("records own lesson progress", !r.error, r.error);
r = await as("studentA", "update lms.lesson_progress set watched_seconds = 60 where student_id = $1", [id.studentA]);
check("updates own lesson progress", !r.error, r.error);
r = await as("studentA", "insert into lms.lesson_progress (student_id, lesson_id, institution_id, course_id) values ($1,$2,$3,$4)", [id.studentA2, lessonId, ...A]);
check("cannot write another student's progress", !!r.error);
check("sees own attempt", (await count("studentA", "lms.attempts")) === 1);
r = await as("studentA", "update lms.attempt_answers set score = 99 where attempt_id = $1 returning id", [attempt]);
check("cannot mark own answers", r.rows.length === 0);
r = await as("studentA", "insert into lms.attempts (institution_id, assessment_id, course_id, student_id, attempt_number) values ($1,$2,$3,$4,2)", [id.instA, assessment, id.courseA, id.studentA]);
check("cannot create attempts directly", !!r.error);
r = await as("studentA", "update lms.attempts set score = 100 where id = $1 returning id", [attempt]);
check("cannot change own score", r.rows.length === 0);
r = await as("studentA", "insert into lms.code_submissions (institution_id, course_id, question_id, student_id, kind, language, source) values ($1,$2,$3,$4,'submit','python','print(3)')", [...A, q, id.studentA]);
check("cannot insert code submissions directly", !!r.error);
check("sees only own live participation", (await count("studentA", "lms.live_participants")) === 1);
r = await as("studentA", "select full_name from lms.course_lecturer_names($1)", [[id.courseA]]);
check("student sees the course lecturer's name", r.rows.length === 1 && r.rows[0].full_name === "lecturerA", r.error ?? JSON.stringify(r.rows));
r = await as("studentA2", "select full_name from lms.course_lecturer_names($1)", [[id.courseA]]);
check("unregistered student gets no lecturer names", r.rows.length === 0, r.error ?? JSON.stringify(r.rows));
r = await as("studentA", "select full_name from lms.course_lecturer_names($1)", [[id.courseB]]);
check("no lecturer names for another institution's course", r.rows.length === 0, r.error ?? JSON.stringify(r.rows));
r = await as("studentA", "select lms.record_live_attendance($1,$2)", [live, id.studentA]);
check("cannot call record_live_attendance", !!r.error && /permission denied/.test(r.error), r.error);

console.log("\nunregistered student (studentA2), same institution");
check("does not see course settings", (await count("studentA2", "lms.course_settings")) === 0);
check("does not see lessons", (await count("studentA2", "lms.lessons")) === 0);
r = await as("studentA2", "insert into lms.lesson_progress (student_id, lesson_id, institution_id, course_id) values ($1,$2,$3,$4)", [id.studentA2, lessonId, ...A]);
check("cannot record progress", !!r.error);

console.log("\nassigned lecturer (lecturerA)");
check("sees all lessons incl. drafts", (await count("lecturerA", "lms.lessons")) === 3);
check("sees questions", (await count("lecturerA", "lms.questions")) === 1);
check("sees answer keys", (await count("lecturerA", "lms.question_keys")) === 1);
check("sees all test cases", (await count("lecturerA", "lms.test_cases")) === 2);
check("sees all assessments", (await count("lecturerA", "lms.assessments")) === 2);
r = await as("lecturerA", "insert into lms.sections (institution_id, course_id, title) values ($1,$2,'Week 2')", A);
check("adds a section", !r.error, r.error);
r = await as("lecturerA", "update lms.attempts set score = 7, status = 'graded' where id = $1 returning id", [attempt]);
check("grades an attempt", r.rows.length === 1, r.error);
check("sees all live participants", (await count("lecturerA", "lms.live_participants")) === 3);
r = await as("lecturerA", "update lms.attempt_answers set score = 1, feedback = 'Well argued' where id = $1 returning id", [answerId]);
check("marks an answer and leaves feedback", r.rows.length === 1, r.error);
r = await as("lecturerA", "insert into lms.course_staff (institution_id, course_id, user_id) values ($1,$2,$3)", [...A, id.lecturerA2]);
check("cannot assign course staff", !!r.error);

console.log("\nunassigned lecturer (lecturerA2), before and after TA assignment");
check("sees nothing before assignment", (await count("lecturerA2", "lms.lessons")) === 0);
r = await as("adminA", "insert into lms.course_staff (institution_id, course_id, user_id) values ($1,$2,$3)", [...A, id.lecturerA2]);
check("admin assigns them as TA", !r.error, r.error);
check("TA sees all lessons", (await count("lecturerA2", "lms.lessons")) === 3);
check("TA sees answer keys", (await count("lecturerA2", "lms.question_keys")) === 1);

console.log("\nother institution (lecturerB)");
check("sees no lessons", (await count("lecturerB", "lms.lessons")) === 0);
check("sees no questions", (await count("lecturerB", "lms.questions")) === 0);
r = await as("lecturerB", "insert into lms.sections (institution_id, course_id, title) values ($1,$2,'x')", A);
check("cannot add content to another institution's course", !!r.error);

console.log("\ninstitution admin (adminA)");
check("sees all lessons", (await count("adminA", "lms.lessons")) === 3);

console.log("\nlive attendance bridge (service role)");
r = await as(null, "select lms.record_live_attendance($1,$2) as res", [live, id.studentA], "service_role");
check("records attendance for registered participant", r.rows[0]?.res?.code === "SUCCESS", r.error ?? JSON.stringify(r.rows[0]?.res));
check("status is present (joined on time)", r.rows[0]?.res?.status === "present", JSON.stringify(r.rows[0]?.res));
const rec = (await db.query("select method::text, recorded_by, sync_source::text, device_info from public.attendance_records where student_id = $1", [id.studentA])).rows[0];
check("record method is 'online' with no recorder", rec?.method === "online" && rec?.recorded_by === null, JSON.stringify(rec));
r = await as(null, "select lms.record_live_attendance($1,$2) as res", [live, id.studentA], "service_role");
check("second call is a duplicate, not an error", r.rows[0]?.res?.code === "DUPLICATE", JSON.stringify(r.rows[0]?.res));
r = await as(null, "select lms.record_live_attendance($1,$2) as res", [live, id.studentA2], "service_role");
check("unregistered participant is rejected", r.rows[0]?.res?.code === "NOT_REGISTERED", JSON.stringify(r.rows[0]?.res));
r = await as(null, "select lms.record_live_attendance($1,$2) as res", [live, id.studentLate], "service_role");
check("late joiner is recorded as late", r.rows[0]?.res?.status === "late", r.error ?? JSON.stringify(r.rows[0]?.res));
check("student sees the online record in attendee app", (await count("studentA", "public.attendance_records")) === 1);
r = await as("studentA", "select feedback from lms.attempt_answers where id = $1", [answerId]);
check("student reads the lecturer's feedback", r.rows[0]?.feedback === "Well argued", JSON.stringify(r.rows));

console.log("\ncertificates");
const certId = (await db.query(
  "insert into lms.certificates (institution_id, course_id, student_id, code, student_name, course_code, course_title, institution_name) values ($1,$2,$3,'ABCDEF123456','Student A','CSC101','Intro','A') returning id",
  [id.instA, id.courseA, id.studentA]
)).rows[0].id;
check("student sees own certificate", (await count("studentA", "lms.certificates")) === 1);
check("other student doesn't see it", (await count("studentA2", "lms.certificates")) === 0);
check("lecturer sees the course's certificates", (await count("lecturerA", "lms.certificates")) === 1);
r = await as("studentA", "insert into lms.certificates (institution_id, course_id, student_id, code, student_name, course_code, course_title, institution_name) values ($1,$2,$3,'ZZZZZZ999999','x','x','x','x')", [...A, id.studentA]);
check("student can't issue a certificate", !!r.error);
r = await as("lecturerA", "update lms.certificates set student_name = 'Someone else' where id = $1 returning id", [certId]);
check("lecturer can't edit certified details", !!r.error);
r = await as("lecturerA", "update lms.certificates set revoked_at = now() where id = $1 returning id", [certId]);
check("lecturer can revoke", r.rows.length === 1, r.error);
r = await as("studentA", "update lms.certificates set revoked_at = null where id = $1 returning id", [certId]);
check("student can't un-revoke", !!r.error || r.rows.length === 0);
r = await as(null, "select * from lms.verify_certificate('abcdef123456 ')", [], "service_role");
check("verification finds the code (case and spaces ignored) and shows revoked", r.rows[0]?.course_code === "CSC101" && r.rows[0]?.revoked === true, r.error ?? JSON.stringify(r.rows));
r = await as(null, "select * from lms.verify_certificate('NOPE00000000')", [], "service_role");
check("unknown code returns nothing", r.rows.length === 0);

console.log("\nlesson Q&A");
const draftLessonId = (await db.query("select id from lms.lessons where title='Draft'")).rows[0].id;
r = await as("studentA", "insert into lms.discussion_questions (lesson_id, title, body) values ($1, 'How do stacks work?', 'Please explain') returning id, author_id, author_name, author_is_staff, course_id", [lessonId]);
check("enrolled student asks a question", r.rows.length === 1, r.error);
const qId = r.rows[0]?.id;
check("author is set by the database", r.rows[0]?.author_id === id.studentA && r.rows[0]?.author_name === "studentA" && r.rows[0]?.author_is_staff === false && r.rows[0]?.course_id === id.courseA, JSON.stringify(r.rows[0]));
r = await as("studentA", "insert into lms.discussion_questions (lesson_id, title, author_id) values ($1, 'Spoof', $2)", [lessonId, id.lecturerA]);
check("can't choose the author", !!r.error, "insert allowed");
r = await as("studentA", "insert into lms.discussion_questions (lesson_id, title) values ($1, 'On a draft')", [draftLessonId]);
check("can't ask on an unpublished lesson", !!r.error);
r = await as("studentA2", "insert into lms.discussion_questions (lesson_id, title) values ($1, 'Not enrolled')", [lessonId]);
check("unenrolled student can't ask", !!r.error);
check("unenrolled student can't read questions", (await count("studentA2", "lms.discussion_questions")) === 0);
check("other institution's lecturer can't read questions", (await count("lecturerB", "lms.discussion_questions")) === 0);
check("another enrolled student reads it", (await count("studentLate", "lms.discussion_questions")) === 1);
r = await as("studentLate", "insert into lms.discussion_replies (question_id, body) values ($1, 'Last in, first out') returning author_name", [qId]);
check("enrolled student replies", r.rows[0]?.author_name === "studentLate", r.error);
r = await as("studentLate", "update lms.discussion_questions set is_answered = true where id = $1 returning id", [qId]);
check("another student can't mark it answered", !!r.error || r.rows.length === 0);
r = await as("studentLate", "update lms.discussion_questions set title = 'Hijacked' where id = $1 returning id", [qId]);
check("another student can't edit the question", r.rows.length === 0);
r = await as(null, "select is_answered, reply_count from lms.discussion_questions where id = $1", [qId], "service_role");
check("student reply counted, not answered", r.rows[0]?.reply_count === 1 && r.rows[0]?.is_answered === false, JSON.stringify(r.rows));
r = await as("lecturerA", "insert into lms.discussion_replies (question_id, body) values ($1, 'Correct: push and pop at the top.') returning author_is_staff", [qId]);
check("lecturer reply is marked as staff", r.rows[0]?.author_is_staff === true, r.error);
r = await as(null, "select is_answered, answered_at, reply_count from lms.discussion_questions where id = $1", [qId], "service_role");
check("lecturer reply marks the question answered", r.rows[0]?.is_answered === true && !!r.rows[0]?.answered_at && r.rows[0]?.reply_count === 2, JSON.stringify(r.rows));
r = await as("studentA", "update lms.discussion_questions set is_answered = false where id = $1 returning is_answered", [qId]);
check("the asker can change answered status", r.rows[0]?.is_answered === false, r.error);
r = await as("studentA", "update lms.discussion_questions set reply_count = 99 where id = $1", [qId]);
check("can't change reply count directly", !!r.error);
r = await as("studentA", "delete from lms.discussion_replies where author_id = $1 returning id", [id.studentLate]);
check("can't delete someone else's reply", r.rows.length === 0);
r = await as("lecturerA", "delete from lms.discussion_replies where author_id = $1 returning id", [id.studentLate]);
check("lecturer can remove a reply", r.rows.length === 1, r.error);

console.log("\nassignments");
const mkAssignment = async (title, extra) => (await as("lecturerA", `insert into lms.assignments (course_id, title, max_points, is_published, due_at, allow_late) values ($1, $2, 100, ${extra}) returning id, institution_id, created_by`, [id.courseA, title]));
r = await mkAssignment("Open", "true, now() + interval '7 days', false");
check("lecturer creates an assignment; institution and author set", r.rows[0]?.institution_id === id.instA && r.rows[0]?.created_by === id.lecturerA, r.error);
const openA = r.rows[0]?.id;
const draftA = (await mkAssignment("Draft", "false, null, true")).rows[0]?.id;
const closedA = (await mkAssignment("Closed", "true, now() - interval '1 day', false")).rows[0]?.id;
const lateOkA = (await mkAssignment("Late ok", "true, now() - interval '1 day', true")).rows[0]?.id;
r = await as("lecturerB", "insert into lms.assignments (course_id, title) values ($1, 'X')", [id.courseA]);
check("another institution's lecturer can't create one", !!r.error);
r = await as("studentA", "insert into lms.assignments (course_id, title) values ($1, 'X')", [id.courseA]);
check("a student can't create one", !!r.error);
check("enrolled student sees only published assignments", (await count("studentA", "lms.assignments")) === 3);
check("unenrolled student sees none", (await count("studentA2", "lms.assignments")) === 0);
r = await as("studentA", "insert into lms.assignment_submissions (assignment_id, comment) values ($1, 'My essay') returning id, student_id, is_late, status", [openA]);
check("enrolled student submits; the database sets who and when", r.rows[0]?.student_id === id.studentA && r.rows[0]?.is_late === false && r.rows[0]?.status === "submitted", r.error);
const subA = r.rows[0]?.id;
r = await as("studentA", "insert into lms.assignment_submissions (assignment_id, student_id) values ($1, $2)", [lateOkA, id.studentLate]);
check("can't submit as someone else", !!r.error);
r = await as("studentA", "insert into lms.assignment_submissions (assignment_id) values ($1)", [draftA]);
check("can't submit to an unpublished assignment", !!r.error);
r = await as("studentA", "insert into lms.assignment_submissions (assignment_id) values ($1)", [closedA]);
check("can't submit after the deadline when late work isn't accepted", !!r.error);
r = await as("studentA", "insert into lms.assignment_submissions (assignment_id) values ($1) returning is_late", [lateOkA]);
check("late work is accepted when allowed, and marked late", r.rows[0]?.is_late === true, r.error);
r = await as("lecturerA", "insert into lms.assignment_submissions (assignment_id) values ($1)", [openA]);
check("course staff can't submit", !!r.error);
r = await as("studentA2", "insert into lms.assignment_submissions (assignment_id) values ($1)", [openA]);
check("unenrolled student can't submit", !!r.error);
check("other students can't see a submission", (await count("studentLate", "lms.assignment_submissions")) === 0);
r = await as("studentA", "update lms.assignment_submissions set score = 100 where id = $1", [subA]);
check("a student can't mark their own work", !!r.error);
r = await as("studentA", "update lms.assignment_submissions set comment = 'Revised' where id = $1 returning comment", [subA]);
check("a student can resubmit before marking", r.rows[0]?.comment === "Revised", r.error);
r = await as("lecturerA", "update lms.assignment_submissions set score = 150 where id = $1", [subA]);
check("score can't exceed the assignment's marks", !!r.error);
r = await as("lecturerA", "update lms.assignment_submissions set score = 80, feedback = 'Good' where id = $1 returning status, graded_by", [subA]);
check("lecturer marks it; status and marker set", r.rows[0]?.status === "graded" && r.rows[0]?.graded_by === id.lecturerA, r.error);
r = await as("lecturerA", "update lms.assignment_submissions set comment = 'Edited by staff' where id = $1", [subA]);
check("staff can't change a student's comment", !!r.error);
r = await as("studentA", "update lms.assignment_submissions set comment = 'Too late' where id = $1", [subA]);
check("a student can't change marked work", !!r.error);
check("another institution's lecturer can't see submissions", (await count("lecturerB", "lms.assignment_submissions")) === 0);
r = await as("studentA", "insert into lms.assignment_files (institution_id, course_id, submission_id, storage_path, file_name, mime_type, size_bytes) values ($1, $2, $3, 'x', 'x.pdf', 'application/pdf', 1)", [...A, subA]);
check("students can't write file records directly", !!r.error);
r = { rows: (await db.query("select public from storage.buckets where id = 'lms-assignment-files'")).rows };
check("the assignment files bucket is private", r.rows[0]?.public === false, JSON.stringify(r.rows));

console.log("\ngradebook settings");
r = await as("lecturerA", "update lms.course_settings set quiz_weight = 40, assignment_weight = 60, grades_visible = false where course_id = $1 returning quiz_weight", [id.courseA]);
check("lecturer sets grade weights and hides grades", Number(r.rows[0]?.quiz_weight) === 40, r.error);
r = await as("lecturerA", "update lms.course_settings set quiz_weight = 70, assignment_weight = 60 where course_id = $1", [id.courseA]);
check("weights must add up to 100", !!r.error);
r = await as("studentA", "update lms.course_settings set grades_visible = true where course_id = $1 returning course_id", [id.courseA]);
check("a student can't change grade settings", !!r.error || r.rows.length === 0);

console.log("\nannouncements");
r = await as("lecturerA", "insert into lms.announcements (course_id, title, body) values ($1, '  Welcome  ', '<p>Hi</p>') returning id, author_id, author_name, institution_id, title", [id.courseA]);
check("lecturer posts; author, institution set and title trimmed", r.rows[0]?.author_id === id.lecturerA && r.rows[0]?.institution_id === id.instA && r.rows[0]?.title === "Welcome", r.error);
const annId = r.rows[0]?.id;
r = await as("studentA", "insert into lms.announcements (course_id, title) values ($1, 'Fake')", [id.courseA]);
check("a student can't post", !!r.error);
r = await as("lecturerB", "insert into lms.announcements (course_id, title) values ($1, 'X')", [id.courseA]);
check("another institution's lecturer can't post", !!r.error);
r = await as("lecturerA", "insert into lms.announcements (course_id, title, author_id) values ($1, 'X', $2)", [id.courseA, id.studentA]);
check("can't post as someone else", !!r.error);
check("enrolled student reads it", (await count("studentA", "lms.announcements")) === 1);
check("unenrolled student can't read it", (await count("studentA2", "lms.announcements")) === 0);
check("another institution's lecturer can't read it", (await count("lecturerB", "lms.announcements")) === 0);
r = await as("studentA", "update lms.announcements set title = 'Hacked' where id = $1 returning id", [annId]);
check("a student can't edit it", !!r.error || r.rows.length === 0);
r = await as("studentA", "delete from lms.announcements where id = $1 returning id", [annId]);
check("a student can't delete it", !!r.error || r.rows.length === 0);
r = await as("lecturerA", "update lms.announcements set is_pinned = true where id = $1 returning is_pinned", [annId]);
check("lecturer pins it", r.rows[0]?.is_pinned === true, r.error);
r = await as("lecturerA", "delete from lms.announcements where id = $1 returning id", [annId]);
check("lecturer deletes it", r.rows.length === 1, r.error);

console.log("\nforum");
r = await as("studentA", "insert into lms.forum_threads (course_id, title, body) values ($1, '  Study group?  ', 'Who wants to revise?') returning id, author_id, author_is_staff, institution_id, title", [id.courseA]);
check("enrolled student starts a thread; author and institution set", r.rows[0]?.author_id === id.studentA && r.rows[0]?.author_is_staff === false && r.rows[0]?.institution_id === id.instA && r.rows[0]?.title === "Study group?", r.error);
const threadId = r.rows[0]?.id;
r = await as("studentA2", "insert into lms.forum_threads (course_id, title) values ($1, 'Not enrolled')", [id.courseA]);
check("unenrolled student can't start a thread", !!r.error);
r = await as("lecturerB", "insert into lms.forum_threads (course_id, title) values ($1, 'Other inst')", [id.courseA]);
check("another institution's lecturer can't start a thread", !!r.error);
r = await as("studentA", "insert into lms.forum_threads (course_id, title, author_id) values ($1, 'Spoof', $2)", [id.courseA, id.lecturerA]);
check("can't post a thread as someone else", !!r.error);
check("unenrolled student can't read threads", (await count("studentA2", "lms.forum_threads")) === 0);
r = await as("lecturerA", "insert into lms.forum_posts (thread_id, body) values ($1, 'Good idea') returning author_is_staff", [threadId]);
check("lecturer replies, marked as staff", r.rows[0]?.author_is_staff === true, r.error);
r = await as("studentLate", "insert into lms.forum_posts (thread_id, body) values ($1, 'Count me in') returning id", [threadId]);
check("another enrolled student replies", r.rows.length === 1, r.error);
const latePost = r.rows[0]?.id;
r = await as("studentA", "select reply_count, last_reply_name from lms.forum_threads where id = $1", [threadId]);
check("reply count and latest replier kept", r.rows[0]?.reply_count === 2, JSON.stringify(r.rows));
r = await as("studentA", "update lms.forum_threads set is_pinned = true where id = $1", [threadId]);
check("a student can't pin their thread", !!r.error);
r = await as("studentA", "update lms.forum_threads set title = 'Study group (Friday)' where id = $1 returning title", [threadId]);
check("the author can edit their thread", r.rows[0]?.title === "Study group (Friday)", r.error);
r = await as("studentLate", "update lms.forum_threads set title = 'Hijacked' where id = $1 returning id", [threadId]);
check("another student can't edit it", !!r.error || r.rows.length === 0);
r = await as("studentLate", "delete from lms.forum_threads where id = $1 returning id", [threadId]);
check("another student can't delete it", !!r.error || r.rows.length === 0);
r = await as("lecturerA", "update lms.forum_threads set is_pinned = true, is_locked = true where id = $1 returning is_pinned, is_locked", [threadId]);
check("lecturer pins and locks it", r.rows[0]?.is_pinned === true && r.rows[0]?.is_locked === true, r.error);
r = await as("studentLate", "insert into lms.forum_posts (thread_id, body) values ($1, 'Too late')", [threadId]);
check("students can't reply to a locked thread", !!r.error);
r = await as("lecturerA", "insert into lms.forum_posts (thread_id, body) values ($1, 'Closing this') returning id", [threadId]);
check("staff can still reply to a locked thread", r.rows.length === 1, r.error);
r = await as("studentA", "delete from lms.forum_posts where id = $1 returning id", [latePost]);
check("a student can't delete someone else's reply", r.rows.length === 0);
r = await as("lecturerA", "delete from lms.forum_posts where id = $1 returning id", [latePost]);
check("lecturer removes a reply; count drops", r.rows.length === 1 && (await as("studentA", "select reply_count from lms.forum_threads where id = $1", [threadId])).rows[0]?.reply_count === 2, r.error);
r = await as("lecturerA", "delete from lms.forum_threads where id = $1 returning id", [threadId]);
check("lecturer deletes the thread and its replies", r.rows.length === 1 && (await count("lecturerA", "lms.forum_posts")) === 0, r.error);

console.log("\nnotes and bookmarks");
r = await as("studentA", "insert into lms.lesson_notes (lesson_id, body, video_seconds) values ($1, 'Remember this', 42) returning id, user_id, course_id, institution_id", [lessonId]);
check("student writes a note; owner, course and institution set", r.rows[0]?.user_id === id.studentA && r.rows[0]?.course_id === id.courseA && r.rows[0]?.institution_id === id.instA, r.error);
const noteId = r.rows[0]?.id;
const draftLesson = (await db.query("select id from lms.lessons where title='Draft'")).rows[0].id;
r = await as("studentA", "insert into lms.lesson_notes (lesson_id, body) values ($1, 'Sneaky')", [draftLesson]);
check("can't note a lesson they can't see", !!r.error);
r = await as("studentA2", "insert into lms.lesson_notes (lesson_id, body) values ($1, 'Not enrolled')", [lessonId]);
check("unenrolled student can't write notes", !!r.error);
r = await as("studentA", "insert into lms.lesson_notes (lesson_id, body, user_id) values ($1, 'Spoof', $2)", [lessonId, id.studentLate]);
check("can't write a note as someone else", !!r.error);
check("other students can't read the note", (await count("studentLate", "lms.lesson_notes")) === 0);
check("course staff can't read the note", (await count("lecturerA", "lms.lesson_notes")) === 0);
r = await as("studentLate", "update lms.lesson_notes set body = 'Hacked' where id = $1 returning id", [noteId]);
check("other students can't edit the note", !!r.error || r.rows.length === 0);
r = await as("lecturerA", "delete from lms.lesson_notes where id = $1 returning id", [noteId]);
check("staff can't delete the note", !!r.error || r.rows.length === 0);
r = await as("studentA", "update lms.lesson_notes set body = 'Remember this well' where id = $1 returning body", [noteId]);
check("the owner edits their note", r.rows[0]?.body === "Remember this well", r.error);
r = await as("studentA", "insert into lms.lesson_bookmarks (lesson_id) values ($1) returning user_id", [lessonId]);
check("student bookmarks a lesson", r.rows[0]?.user_id === id.studentA, r.error);
r = await as("studentA", "insert into lms.lesson_bookmarks (lesson_id) values ($1)", [lessonId]);
check("bookmarking twice is refused", !!r.error);
check("bookmarks are private", (await count("studentLate", "lms.lesson_bookmarks")) === 0 && (await count("lecturerA", "lms.lesson_bookmarks")) === 0);
r = await as("studentA", "delete from lms.lesson_bookmarks where lesson_id = $1 returning lesson_id", [lessonId]);
check("student removes the bookmark", r.rows.length === 1, r.error);
r = await as("studentA", "delete from lms.lesson_notes where id = $1 returning id", [noteId]);
check("the owner deletes their note", r.rows.length === 1, r.error);

console.log("\nlesson resources");
r = await as(null, "insert into lms.lesson_resources (lesson_id, storage_path, file_name, mime_type, size_bytes) values ($1, 'a/b/c/1-slides.pdf', 'Slides.pdf', 'application/pdf', 1000) returning course_id, institution_id", [lessonId], "service_role");
check("server attaches a file; course and institution come from the lesson", r.rows[0]?.course_id === id.courseA && r.rows[0]?.institution_id === id.instA, r.error);
await as(null, "insert into lms.lesson_resources (lesson_id, storage_path, file_name, mime_type, size_bytes) values ($1, 'a/b/d/1-key.pdf', 'Answer key.pdf', 'application/pdf', 1000)", [draftLesson], "service_role");
check("enrolled student sees the published lesson's file only", (await count("studentA", "lms.lesson_resources")) === 1);
check("lecturer sees files on drafts too", (await count("lecturerA", "lms.lesson_resources")) === 2);
check("unenrolled student sees no files", (await count("studentA2", "lms.lesson_resources")) === 0);
check("other institution's lecturer sees no files", (await count("lecturerB", "lms.lesson_resources")) === 0);
r = await as("lecturerA", "insert into lms.lesson_resources (lesson_id, storage_path, file_name, mime_type, size_bytes) values ($1, 'x/y', 'x.pdf', 'application/pdf', 1)", [lessonId]);
check("files can't be recorded directly, even by staff", !!r.error);
r = await as("studentA", "delete from lms.lesson_resources returning id");
check("students can't delete files", !!r.error || r.rows.length === 0);
r = await as("lecturerA", "update lms.lesson_resources set file_name = 'Renamed.pdf' returning id");
check("files can't be changed directly", !!r.error || r.rows.length === 0);
await db.query("delete from lms.lesson_resources");

console.log("\ncalendar");
await db.query("insert into lms.assignments (institution_id, course_id, title, due_at, is_published) values ($1,$2,'Cal due', now() + interval '2 days', true), ($1,$2,'Cal draft', now() + interval '3 days', false)", A);
const range = "now() - interval '30 days', now() + interval '60 days'";
const titles = (rows) => rows.map((e) => `${e.kind}:${e.title}`);
r = await as("studentA", `select * from lms.calendar_events(${range})`);
check("student's calendar lists the due date and live class", titles(r.rows).includes("assignment_due:Cal due") && titles(r.rows).includes("live_class:Live 1"), r.error ?? JSON.stringify(titles(r.rows)));
check("draft assignments stay off the calendar", !titles(r.rows).includes("assignment_due:Cal draft"));
check("live class ends after its duration", r.rows.some((e) => e.kind === "live_class" && Date.parse(e.ends_at) - Date.parse(e.starts_at) === 60 * 60 * 1000));
r = await as("studentA2", `select * from lms.calendar_events(${range})`);
check("unenrolled student's calendar is empty", r.rows.length === 0, r.error);
r = await as("lecturerB", `select * from lms.calendar_events(${range})`);
check("other institution's lecturer sees none of it", r.rows.length === 0, r.error);
r = await as("lecturerA", `select * from lms.calendar_events(${range})`);
check("lecturer sees their course's dates", titles(r.rows).includes("assignment_due:Cal due"), r.error);
r = await as(null, `select * from lms.calendar_events(${range})`, [], "anon");
check("anonymous visitors can't read calendars", !!r.error || r.rows.length === 0);
const tokenA = (await as("studentA", "select lms.my_calendar_token() as t")).rows[0]?.t;
check("student gets a long random feed token", typeof tokenA === "string" && tokenA.length === 64);
check("the same token comes back next time", (await as("studentA", "select lms.my_calendar_token() as t")).rows[0]?.t === tokenA);
check("users can't read the feed table", (await as("studentA", "select count(*) from lms.calendar_feeds")).error !== null);
r = await as("studentA", `select * from lms.calendar_feed($1, ${range})`, [tokenA]);
check("users can't call the feed function themselves", !!r.error);
r = await as(null, `select * from lms.calendar_feed($1, ${range})`, [tokenA], "service_role");
check("server reads the student's events by token", titles(r.rows).includes("assignment_due:Cal due") && !titles(r.rows).includes("assignment_due:Cal draft"), r.error ?? JSON.stringify(titles(r.rows)));
r = await as(null, `select * from lms.calendar_feed($1, ${range})`, ["x".repeat(64)], "service_role");
check("an unknown token returns nothing", r.rows.length === 0, r.error);
const tokenB = (await as("studentA", "select lms.reset_calendar_token() as t")).rows[0]?.t;
r = await as(null, `select * from lms.calendar_feed($1, ${range})`, [tokenA], "service_role");
check("after a reset the old link stops working", tokenB && tokenB !== tokenA && r.rows.length === 0, r.error);
await db.query("delete from lms.assignments where title in ('Cal due', 'Cal draft')");
await db.query("delete from lms.calendar_feeds");

console.log("\ncourse reviews");
r = await as("studentA", "insert into lms.course_reviews (course_id, rating, body) values ($1, 5, 'Clear lectures') returning id, student_id, institution_id", [id.courseA]);
check("enrolled student reviews the course", r.rows[0]?.student_id === id.studentA && r.rows[0]?.institution_id === id.instA, r.error);
const reviewId = r.rows[0]?.id;
r = await as("studentA", "insert into lms.course_reviews (course_id, rating) values ($1, 4)", [id.courseA]);
check("one review per student", !!r.error);
r = await as("studentA2", "insert into lms.course_reviews (course_id, rating) values ($1, 1)", [id.courseA]);
check("unenrolled student can't review", !!r.error);
r = await as("studentLate", "insert into lms.course_reviews (course_id, rating, student_id) values ($1, 1, $2)", [id.courseA, id.studentA2]);
check("can't review as someone else", !!r.error);
r = await as("studentLate", "insert into lms.course_reviews (course_id, rating, response) values ($1, 1, 'Fake reply')", [id.courseA]);
check("students can't write the staff reply", !!r.error);
r = await as("studentA", "insert into lms.course_reviews (course_id, rating) values ($1, 6)", [id.courseB]);
check("ratings outside 1-5 or other courses are refused", !!r.error);
r = await as("studentLate", "insert into lms.course_reviews (course_id, rating) values ($1, 3) returning id", [id.courseA]);
check("a second student reviews", r.rows.length === 1, r.error);
check("students see only their own review", (await count("studentLate", "lms.course_reviews")) === 1);
check("staff can't read the table directly", (await count("lecturerA", "lms.course_reviews")) === 0);
r = await as("lecturerA", "select * from lms.course_reviews_for_staff($1)", [id.courseA]);
check("staff see every review, without the reviewer", r.rows.length === 2 && !("student_id" in r.rows[0]), r.error);
r = await as("studentA", "select * from lms.course_reviews_for_staff($1)", [id.courseA]);
check("students can't list everyone's reviews", r.rows.length === 0, r.error);
r = await as("lecturerB", "select * from lms.course_reviews_for_staff($1)", [id.courseA]);
check("other institution's lecturer sees no reviews", r.rows.length === 0, r.error);
r = await as("studentLate", "select * from lms.course_rating($1)", [id.courseA]);
check("course members see the average and count", Number(r.rows[0]?.average) === 4 && r.rows[0]?.total === 2 && r.rows[0]?.stars5 === 1 && r.rows[0]?.stars3 === 1, r.error ?? JSON.stringify(r.rows));
r = await as("studentA2", "select * from lms.course_rating($1)", [id.courseA]);
check("outsiders see no rating", r.rows[0]?.total === 0, r.error);
r = await as("studentA", "select lms.respond_to_review($1, 'Thanks')", [reviewId]);
check("students can't reply as staff", !!r.error);
r = await as("lecturerA", "select lms.respond_to_review($1, '  Thank you, glad it helped.  ')", [reviewId]);
check("lecturer replies to a review", !r.error, r.error);
r = await as("studentA", "select response, responded_at from lms.course_reviews where id = $1", [reviewId]);
check("the reviewer sees the reply", r.rows[0]?.response === "Thank you, glad it helped." && r.rows[0]?.responded_at !== null, r.error);
r = await as("studentA", "update lms.course_reviews set response = null where id = $1", [reviewId]);
check("the reviewer can't remove the reply", !!r.error);
r = await as("studentA", "update lms.course_reviews set rating = 4, body = 'Clear lectures, fast pace' where id = $1 returning rating", [reviewId]);
check("the reviewer changes their rating", r.rows[0]?.rating === 4, r.error);
r = await as("studentLate", "update lms.course_reviews set rating = 1 where id = $1 returning id", [reviewId]);
check("other students can't change it", r.rows.length === 0);
r = await as("studentA", "delete from lms.course_reviews where id = $1 returning id", [reviewId]);
check("the reviewer deletes their review", r.rows.length === 1, r.error);
await db.query("delete from lms.course_reviews");

console.log("\nlesson prerequisites");
const week2 = (await db.query("insert into lms.sections (institution_id, course_id, title, position) values ($1,$2,'Week 2',1) returning id", A)).rows[0].id;
const gateQuiz = (await db.query("insert into lms.assessments (institution_id, course_id, title, is_published, pass_mark) values ($1,$2,'Gate quiz',true,50) returning id", A)).rows[0].id;
const hiddenQuiz = (await db.query("select id from lms.assessments where title='Hidden quiz'")).rows[0].id;
await db.query(
  `insert into lms.lessons (institution_id, course_id, section_id, kind, title, body, is_published, position, unlock_after_previous, unlock_quiz_id) values
   ($1,$2,$3,'article','Step 1','one',true,1,false,null),
   ($1,$2,$3,'article','Step 2','two',true,2,true,null),
   ($1,$2,$3,'article','Step 3','three',true,3,false,$4),
   ($1,$2,$3,'article','Step 4','four',true,4,false,$5)`,
  [...A, week2, gateQuiz, hiddenQuiz]
);
const step = async (title) => (await db.query("select id from lms.lessons where title=$1", [title])).rows[0].id;
const [step1, step2, step3] = [await step("Step 1"), await step("Step 2"), await step("Step 3")];
const seen = async (user) => (await as(user, "select title from lms.lessons where title like 'Step %' order by title")).rows.map((x) => x.title).join(",");
check("locked lessons are hidden; an unpublished gate quiz doesn't lock", (await seen("studentLate")) === "Step 1,Step 4", await seen("studentLate"));
check("lecturer sees every lesson", (await seen("lecturerA")) === "Step 1,Step 2,Step 3,Step 4");
r = await as("studentLate", "select title, reason, previous_title, quiz_title from lms.locked_lessons($1) order by title", [[id.courseA]]);
check("student gets the locked titles and what unlocks them", JSON.stringify(r.rows) === JSON.stringify([
  { title: "Step 2", reason: "previous", previous_title: "Step 1", quiz_title: null },
  { title: "Step 3", reason: "quiz", previous_title: "Step 2", quiz_title: "Gate quiz" },
]), r.error ?? JSON.stringify(r.rows));
r = await as("lecturerA", "select * from lms.locked_lessons($1)", [[id.courseA]]);
check("staff have no locked lessons", r.rows.length === 0, r.error);
r = await as("studentA2", "select * from lms.locked_lessons($1)", [[id.courseA]]);
check("outsiders get no titles", r.rows.length === 0, r.error);
r = await as("studentLate", "insert into lms.lesson_progress (student_id, lesson_id, institution_id, course_id, completed_at) values ($1,$2,$3,$4, now())", [id.studentLate, step2, ...A]);
check("can't record progress on a locked lesson", !!r.error);
r = await as("studentLate", "insert into lms.lesson_progress (student_id, lesson_id, institution_id, course_id, completed_at) values ($1,$2,$3,$4, now())", [id.studentLate, step1, ...A]);
check("student finishes step 1", !r.error, r.error);
check("finishing the previous lesson unlocks the next", (await seen("studentLate")) === "Step 1,Step 2,Step 4", await seen("studentLate"));
await db.query("insert into lms.attempts (institution_id, assessment_id, course_id, student_id, attempt_number, status, score, max_score) values ($1,$2,$3,$4,1,'graded',40,100)", [id.instA, gateQuiz, id.courseA, id.studentLate]);
check("a score under the pass mark keeps it locked", !(await seen("studentLate")).includes("Step 3"));
await db.query("insert into lms.attempts (institution_id, assessment_id, course_id, student_id, attempt_number, status, score, max_score) values ($1,$2,$3,$4,2,'graded',60,100)", [id.instA, gateQuiz, id.courseA, id.studentLate]);
check("passing the quiz unlocks the lesson", (await seen("studentLate")) === "Step 1,Step 2,Step 3,Step 4", await seen("studentLate"));
check("unlocks are per student", (await seen("studentA")) === "Step 1,Step 4", await seen("studentA"));
const otherQuiz = (await db.query("insert into lms.assessments (institution_id, course_id, title, is_published) values ($1,$2,'B quiz',true) returning id", [id.instB, id.courseB])).rows[0].id;
r = await as("lecturerA", "update lms.lessons set unlock_quiz_id = $1 where id = $2", [otherQuiz, step3]);
check("the unlocking quiz must be in the same course", !!r.error);
r = await as("lecturerA", "update lms.lessons set unlock_after_previous = true where id = $1 returning unlock_after_previous", [step3]);
check("lecturer sets a prerequisite", r.rows[0]?.unlock_after_previous === true, r.error);
await db.query("delete from lms.sections where id = $1", [week2]);
await db.query("delete from lms.assessments where id = any($1)", [[gateQuiz, otherQuiz]]);

console.log("\nmessages");
r = await as("studentA", "select lms.send_message($1, 'Hi', 'Hello', $2) as id", [id.courseA, [id.studentLate]]);
check("students can't send messages", !!r.error);
r = await as("lecturerB", "select lms.send_message($1, 'Hi', 'Hello', $2) as id", [id.courseA, [id.studentA]]);
check("other institution's lecturer can't message these students", !!r.error);
r = await as("lecturerA", "select lms.send_message($1, 'Hi', 'Hello', $2) as id", [id.courseA, [id.studentA2]]);
check("can't message only unregistered students", !!r.error);
r = await as("lecturerA", "select lms.send_message($1, '  Catch up  ', 'Please watch week 1.', $2) as id", [id.courseA, [id.studentA, id.studentLate, id.studentA2]]);
check("lecturer messages two students (the unregistered one is skipped)", !!r.rows[0]?.id, r.error);
const messageId = r.rows[0]?.id;
check("both registered students received it", (await count("lecturerA", "lms.message_recipients")) === 2);
r = await as("studentA", "select subject, sender_name from lms.messages where id = $1", [messageId]);
check("recipient reads the message", r.rows[0]?.subject === "Catch up", r.error);
check("unregistered student can't read it", (await count("studentA2", "lms.messages")) === 0);
check("each student sees only their own recipient row", (await count("studentA", "lms.message_recipients")) === 1);
check("student starts with one unread", (await as("studentA", "select lms.unread_message_count() as n")).rows[0]?.n === 1);
await as("studentA", "select lms.mark_message_read($1)", [messageId]);
check("opening it marks it read", (await as("studentA", "select lms.unread_message_count() as n")).rows[0]?.n === 0);
r = await as("studentA", "insert into lms.message_replies (message_id, student_id, body) values ($1, $2, 'Will do') returning author_name, author_is_staff", [messageId, id.studentA]);
check("student replies in their conversation", r.rows[0]?.author_is_staff === false, r.error);
r = await as("studentA", "insert into lms.message_replies (message_id, student_id, body) values ($1, $2, 'Snooping')", [messageId, id.studentLate]);
check("student can't post in a classmate's conversation", !!r.error);
check("staff see the reply is waiting", (await as("lecturerA", "select staff_unread from lms.message_recipients where student_id = $1", [id.studentA])).rows[0]?.staff_unread === true);
check("classmate can't read the reply", (await count("studentLate", "lms.message_replies")) === 0);
r = await as("lecturerA", "insert into lms.message_replies (message_id, student_id, body) values ($1, $2, 'Great, thanks') returning author_is_staff", [messageId, id.studentA]);
check("lecturer replies", r.rows[0]?.author_is_staff === true, r.error);
check("the student sees it as unread again", (await as("studentA", "select lms.unread_message_count() as n")).rows[0]?.n === 1);
await as("lecturerA", "select lms.mark_thread_seen($1, $2)", [messageId, id.studentA]);
check("lecturer marks the conversation seen", (await as("lecturerA", "select staff_unread from lms.message_recipients where student_id = $1", [id.studentA])).rows[0]?.staff_unread === false);
r = await as("studentA", "insert into lms.message_replies (message_id, student_id, body, author_id) values ($1, $2, 'Spoof', $3)", [messageId, id.studentA, id.lecturerA]);
check("can't reply as someone else", !!r.error);
r = await as("studentA", "update lms.message_recipients set staff_unread = false where message_id = $1", [messageId]);
check("students can't change read flags directly", !!r.error);
r = await as("studentA", "delete from lms.messages where id = $1 returning id", [messageId]);
check("students can't delete messages", !!r.error || r.rows.length === 0);
check("other institution's lecturer sees nothing", (await count("lecturerB", "lms.messages")) === 0 && (await count("lecturerB", "lms.message_replies")) === 0);
r = await as("lecturerA", "delete from lms.messages where id = $1 returning id", [messageId]);
check("lecturer deletes the message and its conversations", r.rows.length === 1 && (await count("lecturerA", "lms.message_replies")) === 0, r.error);

console.log("\nemail notifications");
r = await as("studentA", "select * from lms.my_email_preferences()");
check("emails are on by default", r.rows[0]?.announcements === true && r.rows[0]?.messages === true, r.error);
r = await as("studentA", "select lms.set_email_preferences(false, true)");
check("a student can turn announcement emails off", !r.error, r.error);
r = await as("studentA", "select * from lms.my_email_preferences()");
check("the change is saved", r.rows[0]?.announcements === false && r.rows[0]?.messages === true, JSON.stringify(r.rows));
r = await as("studentLate", "select * from lms.my_email_preferences()");
check("another student's settings are untouched", r.rows[0]?.announcements === true, JSON.stringify(r.rows));
check("users can't read the preferences table", (await as("studentA", "select count(*) from lms.email_preferences")).error !== null);
r = await as("studentA", "update lms.email_preferences set announcements = true");
check("users can't write the preferences table directly", !!r.error);
r = await as(null, "select lms.set_email_preferences(true, true)", [], "anon");
check("anonymous visitors can't change settings", !!r.error);
r = await as("lecturerA", "select * from lms.email_settings_for($1::uuid[])", [[id.studentA, id.studentLate]]);
check("lecturers can't fetch unsubscribe tokens", !!r.error);
r = await as(null, "select * from lms.email_settings_for($1::uuid[])", [[id.studentA, id.studentLate]], "service_role");
const settings = Object.fromEntries((r.rows ?? []).map((x) => [x.user_id, x]));
check("the server gets settings for each student", r.rows?.length === 2 && settings[id.studentA]?.announcements === false && settings[id.studentLate]?.announcements === true, r.error ?? JSON.stringify(r.rows));
const unsubToken = settings[id.studentLate]?.unsubscribe_token ?? "";
check("each student gets a long unsubscribe token", unsubToken.length >= 32 && unsubToken !== settings[id.studentA]?.unsubscribe_token);
r = await as(null, "select * from lms.email_settings_for($1::uuid[])", [[id.studentLate]], "service_role");
check("the token stays the same next time", r.rows[0]?.unsubscribe_token === unsubToken);
r = await as("studentA", "select lms.unsubscribe_email($1, 'messages')", [unsubToken]);
check("users can't call the unsubscribe function", !!r.error);
r = await as(null, "select lms.unsubscribe_email($1, 'messages') as ok", [unsubToken], "service_role");
check("the unsubscribe link works", r.rows[0]?.ok === true, r.error);
r = await as("studentLate", "select * from lms.my_email_preferences()");
check("only message emails were turned off", r.rows[0]?.announcements === true && r.rows[0]?.messages === false, JSON.stringify(r.rows));
r = await as(null, "select lms.unsubscribe_email($1, 'all') as ok", ["x".repeat(64)], "service_role");
check("an unknown token does nothing", r.rows[0]?.ok === false, r.error);
r = await as(null, "select lms.unsubscribe_email($1, 'everything')", [unsubToken], "service_role");
check("an unknown kind is refused", !!r.error);
r = await as("lecturerA", "insert into lms.announcements (course_id, title) values ($1, 'Emailed') returning id", [id.courseA]);
const emailedId = r.rows[0]?.id;
r = await as("lecturerA", "update lms.announcements set emailed_count = 99 where id = $1", [emailedId]);
check("staff can't fake the emailed count", !!r.error);
r = await as(null, "update lms.announcements set emailed_count = 2, emailed_at = now() where id = $1", [emailedId], "service_role");
check("the server records the emailed count", !r.error, r.error);
r = await as("studentA", "select emailed_count from lms.announcements where id = $1", [emailedId]);
check("students can read the announcement with its count", r.rows[0]?.emailed_count === 2, r.error);
await db.query("delete from lms.announcements where id = $1", [emailedId]);
await db.query("delete from lms.email_preferences");

console.log("\npeer review");
r = await as("lecturerA", "insert into lms.assignments (course_id, title, is_published) values ($1, 'Peer essay', true) returning id", [id.courseA]);
const peerA = r.rows[0]?.id;
r = await as("studentA", "insert into lms.assignment_submissions (assignment_id, comment) values ($1, 'Essay by A') returning id", [peerA]);
const peerSubA = r.rows[0]?.id;
r = await as("studentLate", "insert into lms.assignment_submissions (assignment_id, comment) values ($1, 'Essay by Late') returning id", [peerA]);
const peerSubLate = r.rows[0]?.id;
check("two students submit the peer review assignment", !!peerSubA && !!peerSubLate, r.error);
r = await as("studentA", "insert into lms.peer_review_settings (assignment_id, criteria) values ($1, '{Clarity}')", [peerA]);
check("students can't turn peer review on", !!r.error);
r = await as("lecturerB", "insert into lms.peer_review_settings (assignment_id, criteria) values ($1, '{Clarity}')", [peerA]);
check("another institution's lecturer can't turn it on", !!r.error);
r = await as("lecturerA", "insert into lms.peer_review_settings (assignment_id, criteria) values ($1, '{}')", [peerA]);
check("a rubric needs at least one criterion", !!r.error);
r = await as("lecturerA", "insert into lms.peer_review_settings (assignment_id, criteria, reviews_per_student) values ($1, $2, 2) returning course_id, criteria", [peerA, ["  Clarity ", "", "Evidence"]]);
check("lecturer turns peer review on; blanks dropped and course set", r.rows[0]?.course_id === id.courseA && JSON.stringify(r.rows[0]?.criteria) === '["Clarity","Evidence"]', r.error ?? JSON.stringify(r.rows));
check("students can read the rubric", (await as("studentA", "select criteria from lms.peer_review_settings where assignment_id = $1", [peerA])).rows.length === 1);
check("unenrolled students can't", (await as("studentA2", "select criteria from lms.peer_review_settings where assignment_id = $1", [peerA])).rows.length === 0);
r = await as("studentA", "select lms.assign_peer_reviews($1)", [peerA]);
check("students can't assign reviewers", !!r.error);
r = await as("lecturerA", "select lms.assign_peer_reviews($1) as n", [peerA]);
check("with two submissions each reviews the other (capped at 1)", r.rows[0]?.n === 1 * 2, r.error ?? JSON.stringify(r.rows));
r = await as("lecturerA", "select submission_id, reviewer_id from lms.peer_reviews where assignment_id = $1", [peerA]);
const pairs = Object.fromEntries((r.rows ?? []).map((x) => [x.reviewer_id, x.submission_id]));
check("nobody reviews their own work", pairs[id.studentA] === peerSubLate && pairs[id.studentLate] === peerSubA, JSON.stringify(r.rows));
r = await as("studentA", "select * from lms.my_peer_review_tasks($1)", [peerA]);
const taskA = r.rows[0];
check("reviewer sees the work to review, without the author", r.rows.length === 1 && taskA?.submission_comment === "Essay by Late" && !("student_id" in (taskA ?? {})), r.error ?? JSON.stringify(r.rows));
check("reviewer sees only their own review rows", (await count("studentA", "lms.peer_reviews")) === 1);
check("reviewer still can't read the submission row itself", (await as("studentA", "select student_id from lms.assignment_submissions where id = $1", [peerSubLate])).rows.length === 0);
await db.query("insert into lms.assignment_files (institution_id, course_id, submission_id, storage_path, file_name, mime_type, size_bytes) select institution_id, course_id, id, 'peer/late.pdf', 'late.pdf', 'application/pdf', 10 from lms.assignment_submissions where id = $1", [peerSubLate]);
check("reviewer can open the files they review", (await as("studentA", "select id from lms.assignment_files where submission_id = $1", [peerSubLate])).rows.length === 1);
check("unenrolled students can't open them", (await as("studentA2", "select id from lms.assignment_files where submission_id = $1", [peerSubLate])).rows.length === 0);
r = await as("studentA", "update lms.peer_reviews set scores = '{5}', comment = 'Nice' where id = $1", [taskA?.review_id]);
check("a score is needed for every criterion", !!r.error);
r = await as("studentA", "update lms.peer_reviews set scores = '{6,3}', comment = 'Nice' where id = $1", [taskA?.review_id]);
check("scores run from 1 to 5", !!r.error);
r = await as("studentA", "update lms.peer_reviews set scores = '{4,3}', comment = '   ' where id = $1", [taskA?.review_id]);
check("a comment is required", !!r.error);
r = await as("studentLate", "update lms.peer_reviews set scores = '{1,1}', comment = 'Sabotage' where id = $1 returning id", [taskA?.review_id]);
check("students can't write someone else's review", !!r.error || r.rows.length === 0);
r = await as("lecturerA", "update lms.peer_reviews set scores = '{1,1}', comment = 'Staff edit' where id = $1 returning id", [taskA?.review_id]);
check("staff can't rewrite a student's review", !!r.error || r.rows.length === 0);
r = await as("studentA", "update lms.peer_reviews set reviewer_id = $2 where id = $1", [taskA?.review_id, id.studentLate]);
check("reviewers can't be swapped", !!r.error);
r = await as("studentA", "update lms.peer_reviews set scores = '{4,3}', comment = ' Clear and well argued ' where id = $1 returning submitted_at, comment", [taskA?.review_id]);
check("reviewer submits a review", !!r.rows[0]?.submitted_at && r.rows[0]?.comment === "Clear and well argued", r.error);
r = await as("studentLate", "select * from lms.my_peer_feedback($1)", [peerA]);
check("author sees the finished review, anonymously", r.rows.length === 1 && JSON.stringify(r.rows[0]?.scores) === "[4,3]" && !("reviewer_id" in (r.rows[0] ?? {})), r.error ?? JSON.stringify(r.rows));
check("unfinished reviews aren't shown to authors", (await as("studentA", "select * from lms.my_peer_feedback($1)", [peerA])).rows.length === 0);
check("staff see every review with reviewer ids", (await as("lecturerA", "select reviewer_id from lms.peer_reviews where assignment_id = $1 and submitted_at is not null", [peerA])).rows[0]?.reviewer_id === id.studentA);
check("another institution's lecturer sees none", (await count("lecturerB", "lms.peer_reviews")) === 0);
r = await as("lecturerA", "select lms.assign_peer_reviews($1)", [peerA]);
check("reviewers can't be reshuffled once a review is in", !!r.error);
r = await as("lecturerA", "update lms.peer_review_settings set criteria = '{Other}' where assignment_id = $1", [peerA]);
check("the rubric is frozen once a review is in", !!r.error);
r = await as("lecturerA", "update lms.peer_review_settings set due_at = now() - interval '1 hour' where assignment_id = $1 returning due_at", [peerA]);
check("the review deadline can still change", r.rows.length === 1, r.error);
const lateTask = (await as("studentLate", "select * from lms.my_peer_review_tasks($1)", [peerA])).rows[0];
r = await as("studentLate", "update lms.peer_reviews set scores = '{2,2}', comment = 'Late review' where id = $1", [lateTask?.review_id]);
check("no reviews after the review deadline", !!r.error);
r = await as("studentA", "delete from lms.peer_review_settings where assignment_id = $1", [peerA]);
check("students can't turn peer review off", (await as("lecturerA", "select count(*)::int as n from lms.peer_reviews where assignment_id = $1", [peerA])).rows[0]?.n === 2);
r = await as("lecturerA", "delete from lms.peer_review_settings where assignment_id = $1", [peerA]);
check("turning peer review off removes its reviews", !r.error && Number((await db.query("select count(*) from lms.peer_reviews")).rows[0].count) === 0, r.error);
await as("lecturerA", "insert into lms.peer_review_settings (assignment_id, criteria) values ($1, '{Clarity}')", [peerA]);
await as("lecturerA", "select lms.assign_peer_reviews($1)", [peerA]);
await db.query("delete from lms.assignments where id = $1", [peerA]);
check("deleting the assignment removes its peer reviews", Number((await db.query("select count(*) from lms.peer_reviews")).rows[0].count) === 0);

console.log("\ndue-date reminders");
const win = "now(), now() + interval '24 hours'";
const remRows = async () => (await as(null, `select * from lms.due_reminders(${win})`, [], "service_role")).rows ?? [];
r = await as("lecturerA", "insert into lms.assignments (course_id, title, is_published, due_at) values ($1, 'Due soon', true, now() + interval '12 hours') returning id", [id.courseA]);
const dueSoon = r.rows[0]?.id;
await as("lecturerA", "insert into lms.assignments (course_id, title, is_published, due_at) values ($1, 'Due next week', true, now() + interval '7 days')", [id.courseA]);
await as("lecturerA", "insert into lms.assignments (course_id, title, is_published, due_at) values ($1, 'Draft due soon', false, now() + interval '6 hours')", [id.courseA]);
await as("studentA", "insert into lms.assignment_submissions (assignment_id) values ($1)", [dueSoon]);
const quizSoon = (await db.query("insert into lms.assessments (institution_id, course_id, title, is_published, closes_at) values ($1,$2,'Quiz closing',true, now() + interval '3 hours') returning id", A)).rows[0].id;
await db.query("insert into lms.attempts (institution_id, assessment_id, course_id, student_id, attempt_number, status, submitted_at) values ($1,$2,$3,$4,1,'submitted',now())", [id.instA, quizSoon, id.courseA, id.studentLate]);
r = await as("studentA", `select * from lms.due_reminders(${win})`);
check("students can't list reminders", !!r.error);
let rem = await remRows();
const remKey = (x) => `${x.user_id === id.studentA ? "A" : x.user_id === id.studentLate ? "Late" : "?"}:${x.kind}:${x.title}`;
let keys = rem.map(remKey).sort();
check("unsubmitted work due within 24 hours is listed", keys.includes("Late:assignment:Due soon") && keys.includes("A:quiz:Quiz closing"), JSON.stringify(keys));
check("submitted work isn't", !keys.includes("A:assignment:Due soon") && !keys.includes("Late:quiz:Quiz closing"), JSON.stringify(keys));
check("work due later or in drafts isn't", !keys.some((k) => k.includes("next week") || k.includes("Draft")), JSON.stringify(keys));
check("unregistered students get nothing", rem.every((x) => x.user_id === id.studentA || x.user_id === id.studentLate), JSON.stringify(keys));
check("rows carry the course code", rem.every((x) => !!x.course_code));
await as("studentA", "select lms.set_email_preferences(true, true, false)");
keys = (await remRows()).map(remKey);
check("turning reminders off stops them", !keys.some((k) => k.startsWith("A:")), JSON.stringify(keys));
r = await as("studentA", "select * from lms.my_email_preferences()");
check("the reminder setting is saved", r.rows[0]?.reminders === false && r.rows[0]?.announcements === true, JSON.stringify(r.rows));
await as("studentA", "select lms.set_email_preferences(true, true)");
check("older two-setting saves leave reminders on", (await as("studentA", "select * from lms.my_email_preferences()")).rows[0]?.reminders === true);
const tok = (await as(null, "select * from lms.email_settings_for($1::uuid[])", [[id.studentA]], "service_role")).rows[0]?.unsubscribe_token;
r = await as(null, "select lms.unsubscribe_email($1, 'reminders') as ok", [tok], "service_role");
check("the reminders unsubscribe link works", r.rows[0]?.ok === true && (await as("studentA", "select * from lms.my_email_preferences()")).rows[0]?.reminders === false, r.error);
await as("studentA", "select lms.set_email_preferences(true, true, true)");
await as(null, "insert into lms.reminder_log (user_id, kind, item_id) values ($1, 'assignment', $2)", [id.studentLate, dueSoon], "service_role");
keys = (await remRows()).map(remKey);
check("a reminder already sent isn't sent again", !keys.includes("Late:assignment:Due soon") && keys.includes("A:quiz:Quiz closing"), JSON.stringify(keys));
check("users can't read the reminder log", (await as("studentA", "select count(*) from lms.reminder_log")).error !== null);
await as("studentLate", "insert into lms.assignment_submissions (assignment_id) values ($1)", [dueSoon]);
await as("lecturerA", "insert into lms.peer_review_settings (assignment_id, criteria, due_at) values ($1, '{Clarity}', now() + interval '20 hours')", [dueSoon]);
await as("lecturerA", "select lms.assign_peer_reviews($1)", [dueSoon]);
keys = (await remRows()).map(remKey);
check("unwritten peer reviews due soon are listed", keys.includes("A:peer_review:Due soon") && keys.includes("Late:peer_review:Due soon"), JSON.stringify(keys));
const myTask = (await as("studentA", "select * from lms.my_peer_review_tasks($1)", [dueSoon])).rows[0];
await as("studentA", "update lms.peer_reviews set scores = '{4}', comment = 'Good' where id = $1", [myTask?.review_id]);
keys = (await remRows()).map(remKey);
check("finished peer reviews aren't", !keys.includes("A:peer_review:Due soon") && keys.includes("Late:peer_review:Due soon"), JSON.stringify(keys));
await db.query("update lms.institution_access set lms_enabled = false where institution_id = $1", [id.instA]);
check("no reminders where the LMS is switched off", (await remRows()).length === 0);
await db.query("update lms.institution_access set lms_enabled = true where institution_id = $1", [id.instA]);
await db.query("delete from lms.assignments where course_id = $1 and title in ('Due soon', 'Due next week', 'Draft due soon')", [id.courseA]);
await db.query("delete from lms.assessments where id = $1", [quizSoon]);
await db.query("delete from lms.reminder_log");
await db.query("delete from lms.email_preferences");

console.log("\nQ&A upvotes and best answers");
r = await as("studentA", "insert into lms.discussion_questions (lesson_id, title) values ($1, 'Why is quicksort fast?') returning id", [lessonId]);
const vq = r.rows[0]?.id;
check("a question to vote on", !!vq, r.error);
const replyLate = (await as("studentLate", "insert into lms.discussion_replies (question_id, body) values ($1, 'Divide and conquer') returning id", [vq])).rows[0]?.id;
const replyA = (await as("studentA", "insert into lms.discussion_replies (question_id, body) values ($1, 'Thanks!') returning id", [vq])).rows[0]?.id;
r = await as("studentA", "insert into lms.discussion_votes (reply_id) values ($1) returning user_id, course_id", [replyLate]);
check("a student upvotes a classmate's reply", r.rows[0]?.user_id === id.studentA && r.rows[0]?.course_id === id.courseA, r.error);
r = await as("studentA", "insert into lms.discussion_votes (reply_id) values ($1)", [replyLate]);
check("only one vote each", !!r.error);
r = await as("studentA", "insert into lms.discussion_votes (reply_id) values ($1)", [replyA]);
check("no upvoting your own reply", !!r.error);
r = await as("studentA2", "insert into lms.discussion_votes (reply_id) values ($1)", [replyLate]);
check("unenrolled students can't vote", !!r.error);
r = await as("lecturerA", "insert into lms.discussion_votes (reply_id, user_id) values ($1, $2)", [replyLate, id.studentLate]);
check("nobody votes as someone else", !!r.error);
await as("lecturerA", "insert into lms.discussion_votes (reply_id) values ($1)", [replyLate]);
r = await as("studentLate", "select vote_count from lms.discussion_replies where id = $1", [replyLate]);
check("the count is kept by the database", r.rows[0]?.vote_count === 2, JSON.stringify(r.rows));
r = await as("studentLate", "update lms.discussion_replies set vote_count = 99 where id = $1", [replyLate]);
check("users can't set the count", !!r.error);
check("votes are private: you see only your own", (await count("studentLate", "lms.discussion_votes")) === 0 && (await count("studentA", "lms.discussion_votes")) === 1);
r = await as("studentLate", "delete from lms.discussion_votes where reply_id = $1 returning reply_id", [replyLate]);
check("you can't remove someone else's vote", !r.error && r.rows.length === 0);
r = await as("studentA", "delete from lms.discussion_votes where reply_id = $1 returning reply_id", [replyLate]);
check("you can take your vote back", r.rows.length === 1, r.error);
check("and the count drops", (await as("studentA", "select vote_count from lms.discussion_replies where id = $1", [replyLate])).rows[0]?.vote_count === 1);
r = await as("studentLate", "update lms.discussion_questions set best_reply_id = $2 where id = $1 returning id", [vq, replyLate]);
check("only the asker or staff choose the best answer", !!r.error || r.rows.length === 0);
const otherQ = (await as("studentLate", "insert into lms.discussion_questions (lesson_id, title) values ($1, 'Other question') returning id", [lessonId])).rows[0]?.id;
const otherReply = (await as("studentA", "insert into lms.discussion_replies (question_id, body) values ($1, 'Elsewhere') returning id", [otherQ])).rows[0]?.id;
r = await as("studentA", "update lms.discussion_questions set best_reply_id = $2 where id = $1", [vq, otherReply]);
check("the best answer must be a reply to this question", !!r.error);
r = await as("studentA", "update lms.discussion_questions set best_reply_id = $2 where id = $1 returning is_answered, answered_at", [vq, replyLate]);
check("the asker picks a best answer, which marks it answered", r.rows[0]?.is_answered === true && !!r.rows[0]?.answered_at, r.error);
r = await as("lecturerA", "update lms.discussion_questions set best_reply_id = null where id = $1 returning best_reply_id, is_answered", [vq]);
check("staff can clear it; it stays answered", r.rows[0]?.best_reply_id === null && r.rows[0]?.is_answered === true, r.error);
await as("studentA", "update lms.discussion_questions set best_reply_id = $2 where id = $1", [vq, replyLate]);
r = await as("studentLate", "delete from lms.discussion_replies where id = $1", [replyLate]);
check("the reply's author can still delete it", !r.error, r.error);
r = await as("studentA", "select best_reply_id from lms.discussion_questions where id = $1", [vq]);
check("deleting the best answer clears it", r.rows[0]?.best_reply_id === null, JSON.stringify(r.rows));
await db.query("delete from lms.discussion_questions where id = any($1)", [[vq, otherQ]]);

console.log("\nbadges");
r = await as("studentA", "insert into lms.badges_earned (user_id, course_id, badge_key, title) values ($1, $2, 'course-complete', 'Course complete')", [id.studentA, id.courseA]);
check("students can't award themselves badges", !!r.error);
r = await as("lecturerA", "insert into lms.badges_earned (user_id, course_id, badge_key, title) values ($1, $2, 'course-complete', 'Course complete')", [id.studentA, id.courseA]);
check("staff can't award badges directly either", !!r.error);
r = await as(null, "insert into lms.badges_earned (user_id, course_id, badge_key, title, earned_at) values ($1, $2, 'first-lesson', 'First steps', now() - interval '2 days'), ($3, $2, 'first-lesson', 'First steps', now())", [id.studentA, id.courseA, id.studentLate], "service_role");
check("the server records earned badges", !r.error, r.error);
r = await as(null, "insert into lms.badges_earned (user_id, course_id, badge_key, title) values ($1, $2, 'first-lesson', 'First steps') on conflict do nothing returning badge_key", [id.studentA, id.courseA], "service_role");
check("a badge is earned once (the original date stays)", r.rows.length === 0, r.error);
check("students see only their own badges", (await count("studentA", "lms.badges_earned")) === 1);
check("course staff see their course's badges", (await count("lecturerA", "lms.badges_earned")) === 2);
check("other institutions' staff see none", (await count("lecturerB", "lms.badges_earned")) === 0);
r = await as("studentA", "update lms.badges_earned set earned_at = now() - interval '1 year'");
check("students can't change their badges", !!r.error);
r = await as("studentA", "delete from lms.badges_earned returning badge_key");
check("or delete them", !!r.error || r.rows.length === 0);
await db.query("delete from lms.badges_earned");

console.log("\nLMS switched per institution");
check("member sees their institution's LMS switch", (await as("studentA", "select lms_enabled from lms.institution_access")).rows[0]?.lms_enabled === true);
check("other institution's lecturer can't see A's switch", (await count("lecturerB", "lms.institution_access")) === 0);
r = await as("adminA", "update lms.institution_access set lms_enabled = false where institution_id = $1 returning 1", [id.instA]);
check("institution admin can't flip the switch", r.rows.length === 0);
r = await as("lecturerB", "insert into lms.institution_access (institution_id, lms_enabled) values ($1, true)", [id.instB]);
check("lecturer can't enable LMS for their own institution", !!r.error);
check("attendee data still readable without LMS (lecturerB's course)", (await count("lecturerB", "public.courses")) === 1);

r = await as("superAdmin", "update lms.institution_access set lms_enabled = false where institution_id = $1 returning 1", [id.instA]);
check("super admin switches LMS off for institution A", r.rows.length === 1, r.error);
check("student sees no lessons when LMS is off", (await count("studentA", "lms.lessons")) === 0);
check("student sees no course settings when LMS is off", (await count("studentA", "lms.course_settings")) === 0);
check("lecturer sees no lessons when LMS is off", (await count("lecturerA", "lms.lessons")) === 0);
check("lecturer sees no answer keys when LMS is off", (await count("lecturerA", "lms.question_keys")) === 0);
r = await as("lecturerA", "insert into lms.sections (institution_id, course_id, title) values ($1,$2,'Off')", A);
check("lecturer can't add content when LMS is off", !!r.error);
// studentA could update their own progress earlier; only the switch blocks it now.
r = await as("studentA", "update lms.lesson_progress set watched_seconds = 99 where student_id = $1 returning 1", [id.studentA]);
check("student can't update own progress when LMS is off", !!r.error || r.rows.length === 0);
r = await as("adminA", "insert into lms.course_staff (institution_id, course_id, user_id) values ($1,$2,$3)", [...A, id.studentA2]);
check("admin can't assign TAs when LMS is off", !!r.error);
check("super admin still sees lessons for support", (await count("superAdmin", "lms.lessons")) === 3);
check("attendance records unaffected when LMS is off", (await count("studentA", "public.attendance_records")) === 1);

r = await as("superAdmin", "update lms.institution_access set lms_enabled = true where institution_id = $1 returning 1", [id.instA]);
check("switching it back on restores access", r.rows.length === 1 && (await count("studentA", "lms.lessons")) === 1);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
