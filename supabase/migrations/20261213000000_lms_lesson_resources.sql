-- =====================================================================
-- Maideen LMS: downloadable lesson resources (slides, handouts, worksheets).
--
-- Course staff attach files to a lesson; anyone who can see the lesson can
-- download them. A resource is visible exactly when its lesson is (drafts and
-- locked lessons stay hidden from students, as do courses with LMS off).
--
-- Files live in the private lms-lesson-resources bucket under
-- <institution>/<course>/<lesson>/. Lecturers upload through one-time signed
-- upload URLs that the LMS server issues after checking they manage the
-- course; the server then records the file (service role) once it has
-- confirmed the upload is in that lesson's folder. Downloads go through the
-- server, which reads the row as the signed-in user (so RLS decides) and
-- issues a short-lived signed link.
-- =====================================================================

create table lms.lesson_resources (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  lesson_id uuid not null references lms.lessons(id) on delete cascade,
  storage_path text not null unique,
  file_name text not null check (char_length(file_name) between 1 and 255),
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0),
  uploaded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index lesson_resources_lesson_idx on lms.lesson_resources (lesson_id, created_at);
create index lesson_resources_course_idx on lms.lesson_resources (course_id);

-- Course and institution always come from the lesson.
create or replace function lms.lesson_resource_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public, lms, pg_temp
as $$
declare
  v_lesson lms.lessons%rowtype;
begin
  select * into v_lesson from lms.lessons where id = new.lesson_id;
  if not found then
    raise exception 'Lesson not found';
  end if;
  new.course_id := v_lesson.course_id;
  new.institution_id := v_lesson.institution_id;
  return new;
end;
$$;
create trigger lesson_resources_before_insert before insert on lms.lesson_resources
  for each row execute function lms.lesson_resource_before_insert();

-- ---------------------------------------------------------------- privileges
alter table lms.lesson_resources enable row level security;

-- Users only read; the LMS server writes with the service role after its checks.
revoke all on lms.lesson_resources from anon, authenticated;
grant select on lms.lesson_resources to authenticated;
grant all on lms.lesson_resources to service_role;

-- RLS on lms.lessons applies inside the subquery, so this follows the
-- lesson's own visibility (staff, published + unlocked, LMS switched on).
create policy lesson_resources_select on lms.lesson_resources
  for select using (
    lms.can_view_course(course_id)
    and exists (select 1 from lms.lessons l where l.id = lesson_id)
  );

revoke all on function lms.lesson_resource_before_insert() from public, anon, authenticated;

-- ---------------------------------------------------------------- storage
-- Private: no storage policies, so only the LMS server (service role) reads
-- files and issues upload links. 20 MB per file.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'lms-lesson-resources',
  'lms-lesson-resources',
  false,
  20971520,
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
    file_size_limit = 20971520,
    allowed_mime_types = excluded.allowed_mime_types;
