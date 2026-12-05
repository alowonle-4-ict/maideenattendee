-- =====================================================================
-- Maideen LMS: switch the LMS on per institution.
--
-- MaideenAttendee must keep working on its own for schools that don't use
-- the LMS, so the switch lives in the lms schema and attendee's tables are
-- untouched. Institutions are off by default; a platform super admin turns
-- the LMS on.
--
-- Enforcement is in the database: lms.can_view_course and
-- lms.can_manage_course (used by every lms RLS policy) now also require the
-- course's institution to have the LMS enabled. With it off, that
-- institution's users can't see course content, quizzes or live classes and
-- can't write anything in lms, whatever client they use. (Students and
-- lecturers can still read their own past progress and attempt rows.)
-- Super admins keep access for support.
-- =====================================================================

create table lms.institution_access (
  institution_id uuid primary key references public.institutions(id) on delete cascade,
  lms_enabled boolean not null default false,
  enabled_at timestamptz,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

create trigger institution_access_updated_at
  before update on lms.institution_access
  for each row execute function public.set_updated_at();

alter table lms.institution_access enable row level security;

-- Members can see whether their institution has the LMS (the app uses this
-- to explain why it's unavailable); only super admins can change it.
create policy institution_access_select on lms.institution_access
  for select using (public.is_super_admin() or public.belongs_to_institution(institution_id));
create policy institution_access_super_write on lms.institution_access
  for all using (public.is_super_admin()) with check (public.is_super_admin());

grant select, insert, update, delete on lms.institution_access to authenticated;
grant all on lms.institution_access to service_role;

create or replace function lms.institution_lms_enabled(p_institution_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, lms, pg_temp
as $$
  select coalesce(
    (select lms_enabled from lms.institution_access where institution_id = p_institution_id),
    false
  );
$$;
grant execute on function lms.institution_lms_enabled(uuid) to authenticated, service_role;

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
      and lms.institution_lms_enabled(c.institution_id)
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
      and lms.institution_lms_enabled(c.institution_id)
      and public.belongs_to_institution(c.institution_id)
      and public.is_registered_for_course(c.id)
  );
$$;

-- course_staff writes are checked against the institution directly, so gate
-- them too: an admin can't assign TAs while the LMS is off.
drop policy course_staff_admin_write on lms.course_staff;
create policy course_staff_admin_write on lms.course_staff
  for all using (
    public.is_super_admin()
    or (public.is_institution_admin(institution_id) and lms.institution_lms_enabled(institution_id))
  )
  with check (
    public.is_super_admin()
    or (public.is_institution_admin(institution_id) and lms.institution_lms_enabled(institution_id))
  );
