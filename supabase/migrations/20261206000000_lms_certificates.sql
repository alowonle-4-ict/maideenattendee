-- =====================================================================
-- Maideen LMS: course completion certificates.
--
-- A course manager switches certificates on per course. A student who has
-- completed every published lesson and passed every published quiz gets a
-- certificate with a public verification code. Certificates are issued
-- only by the LMS server (service role) after it checks eligibility, so a
-- student can't create one for themselves.
-- =====================================================================

alter table lms.course_settings
  add column if not exists certificate_enabled boolean not null default false;

create table lms.certificates (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  -- Short, unguessable code printed on the certificate and used in its QR link.
  code text not null unique check (code ~ '^[A-Z0-9]{12}$'),
  -- Snapshot of what was certified, so later renames don't change old certificates.
  student_name text not null,
  course_code text not null,
  course_title text not null,
  institution_name text not null,
  issued_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_by uuid references public.profiles(id) on delete set null,
  unique (course_id, student_id)
);
create index certificates_student_idx on lms.certificates (student_id);

alter table lms.certificates enable row level security;

grant select on lms.certificates to authenticated;
-- Only the revocation columns are writable, so the certified details can't be edited.
grant update (revoked_at, revoked_by) on lms.certificates to authenticated;
grant all on lms.certificates to service_role;

-- Students see their own certificates; course managers see the course's.
create policy certificates_select on lms.certificates
  for select using (student_id = auth.uid() or lms.can_manage_course(course_id));

-- Course managers can revoke (or un-revoke) a certificate; nothing else.
create policy certificates_manage_update on lms.certificates
  for update using (lms.can_manage_course(course_id))
  with check (lms.can_manage_course(course_id));

-- Verification lookup used by the LMS's public /verify page (server-side):
-- one code in, only what the certificate itself shows out.
create or replace function lms.verify_certificate(p_code text)
returns table (
  student_name text,
  course_code text,
  course_title text,
  institution_name text,
  issued_at timestamptz,
  revoked boolean
)
language sql
stable
security definer
set search_path = public, lms, pg_temp
as $$
  select c.student_name, c.course_code, c.course_title, c.institution_name, c.issued_at, c.revoked_at is not null
  from lms.certificates c
  where c.code = upper(trim(p_code));
$$;

revoke all on function lms.verify_certificate(text) from public;
grant execute on function lms.verify_certificate(text) to authenticated, service_role;
