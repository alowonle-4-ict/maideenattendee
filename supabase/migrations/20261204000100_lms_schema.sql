-- =====================================================================
-- Maideen LMS: schema `lms`
--
-- Builds on MaideenAttendee's tables instead of duplicating them:
--   * public.institutions        tenant boundary
--   * public.profiles/user_roles accounts and roles (one login for both apps)
--   * public.courses             an LMS course IS an attendee course
--   * public.course_lecturers    instructors
--   * public.course_registrations enrollment (so the existing Excel/CSV
--                                 course import also enrolls into the LMS)
--
-- Security model:
--   * Course content is readable by anyone who can see the course.
--   * Answer keys, coding problems and test cases are readable only by
--     course managers. Students get questions through server code that
--     strips answers; grading happens only on the server.
--   * Attempts, answers, code submissions and live participation are
--     written only by server code (service role), so students cannot
--     write their own scores.
-- =====================================================================

create schema if not exists lms;

grant usage on schema lms to authenticated, service_role;

-- ---------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------
create type lms.lesson_kind as enum (
  'video', 'article', 'quiz', 'assignment', 'coding', 'live'
);
create type lms.question_type as enum (
  'single_choice', 'multiple_choice', 'true_false', 'short_answer', 'numeric',
  'fill_blank', 'matching', 'ordering', 'essay', 'file_upload', 'hotspot',
  'coding', 'sql'
);
create type lms.attempt_status as enum ('in_progress', 'submitted', 'graded');
create type lms.submission_kind as enum ('run', 'submit');
create type lms.submission_status as enum ('queued', 'running', 'completed', 'error');
create type lms.live_provider as enum ('zoom', 'google_meet');
create type lms.staff_role as enum ('teaching_assistant');

-- ---------------------------------------------------------------------
-- Course staff beyond the assigned lecturers (user_roles allows one role
-- per user, so per-course roles live here).
-- ---------------------------------------------------------------------
create table lms.course_staff (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role lms.staff_role not null default 'teaching_assistant',
  created_at timestamptz not null default now(),
  unique (course_id, user_id)
);
create index course_staff_user_idx on lms.course_staff (user_id);

-- ---------------------------------------------------------------------
-- Access helpers (security definer so policies don't recurse through RLS)
-- ---------------------------------------------------------------------
create or replace function lms.can_manage_course(p_course_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, lms, pg_temp
as $$
  select public.is_super_admin() or exists (
    select 1 from public.courses c
    where c.id = p_course_id
      and (
        public.is_institution_admin(c.institution_id)
        or (
          public.belongs_to_institution(c.institution_id)
          and (
            public.is_lecturer_assigned(c.id)
            or exists (
              select 1 from lms.course_staff s
              where s.course_id = c.id and s.user_id = auth.uid()
            )
          )
        )
      )
  );
$$;

create or replace function lms.can_view_course(p_course_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, lms, pg_temp
as $$
  select lms.can_manage_course(p_course_id) or exists (
    select 1 from public.courses c
    where c.id = p_course_id
      and public.belongs_to_institution(c.institution_id)
      and public.is_registered_for_course(c.id)
  );
$$;

-- ---------------------------------------------------------------------
-- Course content
-- ---------------------------------------------------------------------
create table lms.course_settings (
  course_id uuid primary key references public.courses(id) on delete cascade,
  institution_id uuid not null references public.institutions(id) on delete cascade,
  is_published boolean not null default false,
  summary text,
  cover_image_url text,
  youtube_playlist_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table lms.sections (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  title text not null,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index sections_course_idx on lms.sections (course_id, position);

create table lms.lessons (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  section_id uuid not null references lms.sections(id) on delete cascade,
  kind lms.lesson_kind not null,
  title text not null,
  position integer not null default 0,
  youtube_video_id text check (youtube_video_id ~ '^[A-Za-z0-9_-]{11}$'),
  duration_seconds integer check (duration_seconds >= 0),
  body text,
  is_preview boolean not null default false,
  is_published boolean not null default false,
  available_from timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint video_lessons_have_video check (kind <> 'video' or youtube_video_id is not null)
);
create index lessons_section_idx on lms.lessons (section_id, position);
create index lessons_course_idx on lms.lessons (course_id);

create table lms.lesson_progress (
  student_id uuid not null references public.profiles(id) on delete cascade,
  lesson_id uuid not null references lms.lessons(id) on delete cascade,
  institution_id uuid not null references public.institutions(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  watched_seconds integer not null default 0 check (watched_seconds >= 0),
  last_position_seconds integer not null default 0 check (last_position_seconds >= 0),
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (student_id, lesson_id)
);
create index lesson_progress_course_idx on lms.lesson_progress (course_id, student_id);

-- ---------------------------------------------------------------------
-- Question bank
-- ---------------------------------------------------------------------
create table lms.questions (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  type lms.question_type not null,
  prompt text not null,
  -- Shown to students: options, matching pairs, image hotspot areas, etc.
  content jsonb not null default '{}'::jsonb,
  points numeric(6, 2) not null default 1 check (points >= 0),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index questions_course_idx on lms.questions (course_id, type);

-- Never shown to students.
create table lms.question_keys (
  question_id uuid primary key references lms.questions(id) on delete cascade,
  institution_id uuid not null references public.institutions(id) on delete cascade,
  answer jsonb not null,
  updated_at timestamptz not null default now()
);

create table lms.coding_problems (
  question_id uuid primary key references lms.questions(id) on delete cascade,
  institution_id uuid not null references public.institutions(id) on delete cascade,
  languages text[] not null check (cardinality(languages) > 0),
  starter_code jsonb not null default '{}'::jsonb,
  time_limit_ms integer not null default 2000 check (time_limit_ms between 100 and 15000),
  memory_limit_kb integer not null default 131072 check (memory_limit_kb between 16384 and 524288),
  compare_mode text not null default 'trim' check (compare_mode in ('exact', 'trim', 'float')),
  float_tolerance numeric check (float_tolerance is null or float_tolerance >= 0),
  updated_at timestamptz not null default now()
);

create table lms.test_cases (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  question_id uuid not null references lms.coding_problems(question_id) on delete cascade,
  input text not null default '',
  expected_output text not null,
  is_sample boolean not null default false,
  weight numeric(6, 2) not null default 1 check (weight >= 0),
  position integer not null default 0,
  created_at timestamptz not null default now()
);
create index test_cases_question_idx on lms.test_cases (question_id, position);

-- ---------------------------------------------------------------------
-- Assessments and attempts
-- ---------------------------------------------------------------------
create table lms.assessments (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  lesson_id uuid references lms.lessons(id) on delete set null,
  title text not null,
  instructions text,
  time_limit_minutes integer check (time_limit_minutes > 0),
  max_attempts integer not null default 1 check (max_attempts > 0),
  shuffle_questions boolean not null default false,
  shuffle_options boolean not null default false,
  pass_mark numeric(5, 2) check (pass_mark between 0 and 100),
  opens_at timestamptz,
  closes_at timestamptz,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint assessment_window check (closes_at is null or opens_at is null or closes_at > opens_at)
);
create index assessments_course_idx on lms.assessments (course_id);

create table lms.assessment_items (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  assessment_id uuid not null references lms.assessments(id) on delete cascade,
  question_id uuid not null references lms.questions(id) on delete restrict,
  position integer not null default 0,
  points_override numeric(6, 2) check (points_override >= 0),
  unique (assessment_id, question_id)
);

create table lms.attempts (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  assessment_id uuid not null references lms.assessments(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  attempt_number integer not null check (attempt_number > 0),
  status lms.attempt_status not null default 'in_progress',
  -- Question order served to this student, so shuffles are stable on reload.
  question_order uuid[] not null default '{}',
  started_at timestamptz not null default now(),
  submitted_at timestamptz,
  score numeric(8, 2),
  max_score numeric(8, 2),
  unique (assessment_id, student_id, attempt_number)
);
create index attempts_student_idx on lms.attempts (student_id, started_at desc);

create table lms.attempt_answers (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  attempt_id uuid not null references lms.attempts(id) on delete cascade,
  question_id uuid not null references lms.questions(id) on delete restrict,
  response jsonb,
  score numeric(6, 2),
  feedback text,
  graded_by uuid references public.profiles(id) on delete set null,
  graded_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (attempt_id, question_id)
);

create table lms.code_submissions (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  question_id uuid not null references lms.coding_problems(question_id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  attempt_answer_id uuid references lms.attempt_answers(id) on delete set null,
  kind lms.submission_kind not null,
  language text not null,
  source text not null check (octet_length(source) <= 65536),
  status lms.submission_status not null default 'queued',
  score numeric(6, 2),
  -- Per test case: passed, time, memory, and for sample cases only the output.
  results jsonb,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index code_submissions_student_idx on lms.code_submissions (student_id, created_at desc);
create index code_submissions_pending_idx on lms.code_submissions (status) where status in ('queued', 'running');

-- ---------------------------------------------------------------------
-- Live classes and the bridge to attendance
-- ---------------------------------------------------------------------
create table lms.live_sessions (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  lesson_id uuid references lms.lessons(id) on delete set null,
  provider lms.live_provider not null,
  title text not null,
  starts_at timestamptz not null,
  duration_minutes integer not null check (duration_minutes between 5 and 600),
  external_meeting_id text,
  -- General join link. Host/start links are credentials and are never stored here.
  join_url text,
  attendance_session_id uuid references public.attendance_sessions(id) on delete set null,
  min_presence_percent integer not null default 75 check (min_presence_percent between 0 and 100),
  recording_youtube_id text check (recording_youtube_id ~ '^[A-Za-z0-9_-]{11}$'),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider, external_meeting_id)
);
create index live_sessions_course_idx on lms.live_sessions (course_id, starts_at desc);

create table lms.live_participants (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  live_session_id uuid not null references lms.live_sessions(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  -- Zoom registrant id: matches webhook events to the student, because
  -- student sign-in emails are generated placeholders.
  provider_registrant_id text,
  personal_join_url text,
  first_joined_at timestamptz,
  last_left_at timestamptz,
  total_seconds integer not null default 0 check (total_seconds >= 0),
  updated_at timestamptz not null default now(),
  unique (live_session_id, student_id)
);
create index live_participants_registrant_idx on lms.live_participants (provider_registrant_id)
  where provider_registrant_id is not null;

-- Called only by the LMS server (service role) after a live class, for each
-- student who met the presence threshold. Writes into MaideenAttendee's
-- attendance records with method 'online'.
create or replace function lms.record_live_attendance(
  p_live_session_id uuid,
  p_student_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, lms, pg_temp
as $$
declare
  v_live lms.live_sessions%rowtype;
  v_session public.attendance_sessions%rowtype;
  v_participant lms.live_participants%rowtype;
  v_late_after integer := 15;
  v_status public.attendance_status;
  v_record_id uuid;
begin
  select * into v_live from lms.live_sessions where id = p_live_session_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'LIVE_SESSION_NOT_FOUND');
  end if;
  if v_live.attendance_session_id is null then
    return jsonb_build_object('ok', false, 'code', 'NO_ATTENDANCE_SESSION');
  end if;

  select * into v_session from public.attendance_sessions where id = v_live.attendance_session_id;
  if not found or v_session.status = 'cancelled' then
    return jsonb_build_object('ok', false, 'code', 'SESSION_CLOSED');
  end if;

  if not exists (
    select 1 from public.course_registrations
    where course_id = v_session.course_id and student_id = p_student_id and status = 'registered'
  ) then
    return jsonb_build_object('ok', false, 'code', 'NOT_REGISTERED');
  end if;

  select * into v_participant from lms.live_participants
  where live_session_id = p_live_session_id and student_id = p_student_id;
  if not found or v_participant.first_joined_at is null then
    return jsonb_build_object('ok', false, 'code', 'DID_NOT_JOIN');
  end if;

  select late_after_minutes into v_late_after
  from public.institution_settings where institution_id = v_session.institution_id;
  v_late_after := coalesce(v_late_after, 15);

  v_status := case
    when v_participant.first_joined_at > v_session.opens_at + make_interval(mins => v_late_after)
      then 'late'::public.attendance_status
    else 'present'::public.attendance_status
  end;

  insert into public.attendance_records (
    institution_id, attendance_session_id, student_id, course_id,
    recorded_by, status, method, scanned_at, sync_source, device_info, is_verified
  ) values (
    v_session.institution_id, v_session.id, p_student_id, v_session.course_id,
    null, v_status, 'online', v_participant.first_joined_at, 'online',
    'lms:' || v_live.provider::text, true
  )
  on conflict (attendance_session_id, student_id) do nothing
  returning id into v_record_id;

  if v_record_id is null then
    return jsonb_build_object('ok', true, 'code', 'DUPLICATE');
  end if;
  return jsonb_build_object('ok', true, 'code', 'SUCCESS', 'record_id', v_record_id, 'status', v_status);
end;
$$;

revoke all on function lms.record_live_attendance(uuid, uuid) from public, anon, authenticated;
grant execute on function lms.record_live_attendance(uuid, uuid) to service_role;

-- ---------------------------------------------------------------------
-- updated_at triggers (reuses public.set_updated_at)
-- ---------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'course_settings', 'sections', 'lessons', 'lesson_progress', 'questions',
    'question_keys', 'coding_problems', 'assessments', 'attempt_answers',
    'live_sessions', 'live_participants'
  ] loop
    execute format(
      'create trigger %I_updated_at before update on lms.%I for each row execute function public.set_updated_at()',
      t, t
    );
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Grants and row-level security
-- ---------------------------------------------------------------------
grant select, insert, update, delete on all tables in schema lms to authenticated;
grant all on all tables in schema lms to service_role;
grant execute on function lms.can_view_course(uuid), lms.can_manage_course(uuid) to authenticated;

do $$
declare
  t text;
begin
  foreach t in array array[
    'course_staff', 'course_settings', 'sections', 'lessons', 'lesson_progress',
    'questions', 'question_keys', 'coding_problems', 'test_cases', 'assessments',
    'assessment_items', 'attempts', 'attempt_answers', 'code_submissions',
    'live_sessions', 'live_participants'
  ] loop
    execute format('alter table lms.%I enable row level security', t);
  end loop;
end $$;

-- Course staff: visible to the course; only admins assign it.
create policy course_staff_select on lms.course_staff
  for select using (lms.can_view_course(course_id));
create policy course_staff_admin_write on lms.course_staff
  for all using (public.is_super_admin() or public.is_institution_admin(institution_id))
  with check (public.is_super_admin() or public.is_institution_admin(institution_id));

-- Course content: readable by the course, written by managers.
create policy course_settings_select on lms.course_settings
  for select using (lms.can_view_course(course_id));
create policy course_settings_manage on lms.course_settings
  for all using (lms.can_manage_course(course_id))
  with check (lms.can_manage_course(course_id));

create policy sections_select on lms.sections
  for select using (lms.can_view_course(course_id));
create policy sections_manage on lms.sections
  for all using (lms.can_manage_course(course_id))
  with check (lms.can_manage_course(course_id));

create policy lessons_select on lms.lessons
  for select using (
    lms.can_manage_course(course_id)
    or (
      lms.can_view_course(course_id)
      and is_published
      and (available_from is null or available_from <= now())
    )
  );
create policy lessons_manage on lms.lessons
  for all using (lms.can_manage_course(course_id))
  with check (lms.can_manage_course(course_id));

-- Progress: students track their own; managers read everyone's.
create policy lesson_progress_select on lms.lesson_progress
  for select using (student_id = auth.uid() or lms.can_manage_course(course_id));
create policy lesson_progress_insert_own on lms.lesson_progress
  for insert with check (student_id = auth.uid() and lms.can_view_course(course_id));
create policy lesson_progress_update_own on lms.lesson_progress
  for update using (student_id = auth.uid())
  with check (student_id = auth.uid() and lms.can_view_course(course_id));

-- Question bank, answer keys, coding problems, test cases: managers only.
create policy questions_manage on lms.questions
  for all using (lms.can_manage_course(course_id))
  with check (lms.can_manage_course(course_id));
create policy question_keys_manage on lms.question_keys
  for all using (exists (
    select 1 from lms.questions q where q.id = question_id and lms.can_manage_course(q.course_id)
  ))
  with check (exists (
    select 1 from lms.questions q where q.id = question_id and lms.can_manage_course(q.course_id)
  ));
create policy coding_problems_manage on lms.coding_problems
  for all using (exists (
    select 1 from lms.questions q where q.id = question_id and lms.can_manage_course(q.course_id)
  ))
  with check (exists (
    select 1 from lms.questions q where q.id = question_id and lms.can_manage_course(q.course_id)
  ));
create policy test_cases_manage on lms.test_cases
  for all using (exists (
    select 1 from lms.questions q where q.id = question_id and lms.can_manage_course(q.course_id)
  ))
  with check (exists (
    select 1 from lms.questions q where q.id = question_id and lms.can_manage_course(q.course_id)
  ));

-- Assessments: students see published ones; items only via the server.
create policy assessments_select on lms.assessments
  for select using (
    lms.can_manage_course(course_id)
    or (lms.can_view_course(course_id) and is_published)
  );
create policy assessments_manage on lms.assessments
  for all using (lms.can_manage_course(course_id))
  with check (lms.can_manage_course(course_id));
create policy assessment_items_manage on lms.assessment_items
  for all using (exists (
    select 1 from lms.assessments a where a.id = assessment_id and lms.can_manage_course(a.course_id)
  ))
  with check (exists (
    select 1 from lms.assessments a where a.id = assessment_id and lms.can_manage_course(a.course_id)
  ));

-- Attempts and answers: students read their own; managers read and grade.
-- Students never insert/update directly: the server writes them.
create policy attempts_select on lms.attempts
  for select using (student_id = auth.uid() or lms.can_manage_course(course_id));
create policy attempts_manage_update on lms.attempts
  for update using (lms.can_manage_course(course_id))
  with check (lms.can_manage_course(course_id));

create policy attempt_answers_select on lms.attempt_answers
  for select using (exists (
    select 1 from lms.attempts a
    where a.id = attempt_id and (a.student_id = auth.uid() or lms.can_manage_course(a.course_id))
  ));
create policy attempt_answers_manage_update on lms.attempt_answers
  for update using (exists (
    select 1 from lms.attempts a where a.id = attempt_id and lms.can_manage_course(a.course_id)
  ))
  with check (exists (
    select 1 from lms.attempts a where a.id = attempt_id and lms.can_manage_course(a.course_id)
  ));

create policy code_submissions_select on lms.code_submissions
  for select using (student_id = auth.uid() or lms.can_manage_course(course_id));

-- Live classes.
create policy live_sessions_select on lms.live_sessions
  for select using (lms.can_view_course(course_id));
create policy live_sessions_manage on lms.live_sessions
  for all using (lms.can_manage_course(course_id))
  with check (lms.can_manage_course(course_id));

create policy live_participants_select on lms.live_participants
  for select using (
    student_id = auth.uid()
    or exists (
      select 1 from lms.live_sessions l
      where l.id = live_session_id and lms.can_manage_course(l.course_id)
    )
  );
