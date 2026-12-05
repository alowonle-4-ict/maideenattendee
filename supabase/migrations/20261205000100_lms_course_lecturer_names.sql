-- =====================================================================
-- Maideen LMS: lecturer names for course pages.
--
-- Students couldn't see "Taught by ..." because MaideenAttendee's
-- profiles_staff_select policy checks the lecturer's role in user_roles,
-- and students may only read their own user_roles row, so the check never
-- passes for them. Rather than change attendee's policies (MaideenAttendee
-- must keep working on its own), the LMS gets a narrow function that
-- returns only lecturer names, only for courses the caller can view.
-- =====================================================================

create or replace function lms.course_lecturer_names(p_course_ids uuid[])
returns table (course_id uuid, full_name text)
language sql
stable
security definer
set search_path = public, lms, pg_temp
as $$
  select cl.course_id, p.full_name
  from public.course_lecturers cl
  join public.profiles p on p.id = cl.lecturer_id
  where cl.course_id = any (p_course_ids)
    and lms.can_view_course(cl.course_id)
  order by cl.course_id, cl.created_at;
$$;

revoke all on function lms.course_lecturer_names(uuid[]) from public, anon;
grant execute on function lms.course_lecturer_names(uuid[]) to authenticated, service_role;
