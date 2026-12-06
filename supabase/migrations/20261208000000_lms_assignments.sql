-- =====================================================================
-- Maideen LMS: assignments with file submissions.
--
-- Course staff set an assignment (instructions, marks, optional due date,
-- whether late work is accepted). Enrolled students submit files plus an
-- optional comment, and may resubmit until it is marked or, if late work
-- isn't accepted, until the due date. Staff mark it with a score and
-- feedback.
--
-- Who, when and whether it's late are set by the database, never by the
-- client. Only course staff can set a score or feedback, and once work is
-- marked the student can no longer change it.
--
-- Files live in the private lms-assignment-files bucket under
-- <institution>/<course>/<assignment>/<student>/. Students upload through
-- one-time signed upload URLs that the LMS server issues after checking
-- access, so files never pass through Vercel's 4.5 MB request limit; file
-- rows and downloads also go through the server (service role).
-- =====================================================================

create table lms.assignments (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  instructions text,
  max_points numeric(6, 2) not null default 100 check (max_points > 0),
  due_at timestamptz,
  allow_late boolean not null default true,
  max_files integer not null default 3 check (max_files between 1 and 10),
  is_published boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index assignments_course_idx on lms.assignments (course_id, due_at);

create table lms.assignment_submissions (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  assignment_id uuid not null references lms.assignments(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  comment text check (char_length(comment) <= 5000),
  status text not null default 'submitted' check (status in ('submitted', 'graded')),
  submitted_at timestamptz not null default now(),
  is_late boolean not null default false,
  score numeric(6, 2) check (score >= 0),
  feedback text check (char_length(feedback) <= 10000),
  graded_by uuid references public.profiles(id) on delete set null,
  graded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (assignment_id, student_id)
);
create index assignment_submissions_assignment_idx on lms.assignment_submissions (assignment_id, status);
create index assignment_submissions_student_idx on lms.assignment_submissions (student_id);

create table lms.assignment_files (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  submission_id uuid not null references lms.assignment_submissions(id) on delete cascade,
  storage_path text not null unique,
  file_name text not null check (char_length(file_name) between 1 and 255),
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0),
  created_at timestamptz not null default now()
);
create index assignment_files_submission_idx on lms.assignment_files (submission_id);

create trigger assignments_updated_at before update on lms.assignments
  for each row execute function public.set_updated_at();
create trigger assignment_submissions_updated_at before update on lms.assignment_submissions
  for each row execute function public.set_updated_at();

-- Institution and author come from the course and the signed-in user.
create or replace function lms.assignment_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public, lms, pg_temp
as $$
begin
  select institution_id into new.institution_id from public.courses where id = new.course_id;
  if new.institution_id is null then
    raise exception 'Course not found';
  end if;
  new.created_by := coalesce(auth.uid(), new.created_by);
  return new;
end;
$$;
create trigger assignments_before_insert before insert on lms.assignments
  for each row execute function lms.assignment_before_insert();

-- ---------------------------------------------------------------- submissions
-- A student submits for themselves, to a published assignment of a course
-- they're enrolled in, within the deadline rules.
create or replace function lms.assignment_submission_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public, lms, pg_temp
as $$
declare
  v_assignment lms.assignments%rowtype;
begin
  select * into v_assignment from lms.assignments where id = new.assignment_id;
  if not found then
    raise exception 'Assignment not found';
  end if;
  if auth.uid() is not null then
    if not v_assignment.is_published or not lms.can_view_course(v_assignment.course_id) then
      raise exception 'Assignment not found';
    end if;
    if not public.is_registered_for_course(v_assignment.course_id) then
      raise exception 'Only students enrolled in the course can submit';
    end if;
    new.student_id := auth.uid();
  end if;
  if v_assignment.due_at is not null and now() > v_assignment.due_at and not v_assignment.allow_late then
    raise exception 'The deadline has passed';
  end if;
  new.course_id := v_assignment.course_id;
  new.institution_id := v_assignment.institution_id;
  new.status := 'submitted';
  new.submitted_at := now();
  new.is_late := v_assignment.due_at is not null and now() > v_assignment.due_at;
  new.score := null;
  new.feedback := null;
  new.graded_by := null;
  new.graded_at := null;
  return new;
end;
$$;
create trigger assignment_submissions_before_insert before insert on lms.assignment_submissions
  for each row execute function lms.assignment_submission_before_insert();

-- Students resubmit (comment and files) until marked; staff mark.
create or replace function lms.assignment_submission_before_update()
returns trigger
language plpgsql
security definer
set search_path = public, lms, pg_temp
as $$
declare
  v_assignment lms.assignments%rowtype;
  v_staff boolean;
begin
  select * into v_assignment from lms.assignments where id = old.assignment_id;
  -- The server (service role) and maintenance have no auth.uid().
  if auth.uid() is null then
    return new;
  end if;
  v_staff := lms.can_manage_course(old.course_id);

  if new.score is distinct from old.score or new.feedback is distinct from old.feedback then
    if not v_staff then
      raise exception 'Only course staff can mark work';
    end if;
    if new.score is not null and new.score > v_assignment.max_points then
      raise exception 'The score is more than the assignment is worth';
    end if;
    new.status := case when new.score is null then 'submitted' else 'graded' end;
    new.graded_by := case when new.score is null then null else auth.uid() end;
    new.graded_at := case when new.score is null then null else now() end;
  end if;

  if new.comment is distinct from old.comment and auth.uid() <> old.student_id then
    raise exception 'Only the student can change their submission';
  end if;

  -- Any update by the student is a resubmission (the server updates the
  -- row before replacing the files, so these checks guard the files too).
  if auth.uid() = old.student_id and not v_staff then
    if old.status = 'graded' then
      raise exception 'This work has been marked and can no longer be changed';
    end if;
    if v_assignment.due_at is not null and now() > v_assignment.due_at and not v_assignment.allow_late then
      raise exception 'The deadline has passed';
    end if;
    new.submitted_at := now();
    new.is_late := v_assignment.due_at is not null and now() > v_assignment.due_at;
  end if;
  return new;
end;
$$;
create trigger assignment_submissions_before_update before update on lms.assignment_submissions
  for each row execute function lms.assignment_submission_before_update();

-- ---------------------------------------------------------------- privileges
alter table lms.assignments enable row level security;
alter table lms.assignment_submissions enable row level security;
alter table lms.assignment_files enable row level security;

revoke all on lms.assignments, lms.assignment_submissions, lms.assignment_files from anon, authenticated;
grant select on lms.assignments, lms.assignment_submissions, lms.assignment_files to authenticated;
grant insert (course_id, title, instructions, max_points, due_at, allow_late, max_files, is_published) on lms.assignments to authenticated;
grant update (title, instructions, max_points, due_at, allow_late, max_files, is_published) on lms.assignments to authenticated;
grant delete on lms.assignments to authenticated;
-- Students send only the assignment and a comment; staff only a score and feedback.
grant insert (assignment_id, comment) on lms.assignment_submissions to authenticated;
grant update (comment, score, feedback) on lms.assignment_submissions to authenticated;
grant all on lms.assignments, lms.assignment_submissions, lms.assignment_files to service_role;

create policy assignments_select on lms.assignments
  for select using (lms.can_manage_course(course_id) or (is_published and lms.can_view_course(course_id)));
create policy assignments_insert on lms.assignments
  for insert with check (lms.can_manage_course(course_id));
create policy assignments_update on lms.assignments
  for update using (lms.can_manage_course(course_id)) with check (lms.can_manage_course(course_id));
create policy assignments_delete on lms.assignments
  for delete using (lms.can_manage_course(course_id));

create policy assignment_submissions_select on lms.assignment_submissions
  for select using (student_id = auth.uid() or lms.can_manage_course(course_id));
create policy assignment_submissions_insert on lms.assignment_submissions
  for insert with check (student_id = auth.uid());
create policy assignment_submissions_update on lms.assignment_submissions
  for update using (student_id = auth.uid() or lms.can_manage_course(course_id))
  with check (student_id = auth.uid() or lms.can_manage_course(course_id));

create policy assignment_files_select on lms.assignment_files
  for select using (
    exists (
      select 1 from lms.assignment_submissions s
      where s.id = submission_id and (s.student_id = auth.uid() or lms.can_manage_course(s.course_id))
    )
  );

revoke all on function lms.assignment_before_insert(), lms.assignment_submission_before_insert(),
  lms.assignment_submission_before_update() from public, anon, authenticated;

-- ---------------------------------------------------------------- storage
-- Private: no storage policies, so only the LMS server (service role) reads
-- files and issues upload links. 10 MB per file.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'lms-assignment-files',
  'lms-assignment-files',
  false,
  10485760,
  array[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/plain',
    'text/csv',
    'image/png',
    'image/jpeg',
    'application/zip',
    'application/x-zip-compressed'
  ]
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;
