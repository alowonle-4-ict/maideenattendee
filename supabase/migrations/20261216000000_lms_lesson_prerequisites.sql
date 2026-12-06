-- =====================================================================
-- Maideen LMS: lesson prerequisites.
--
-- Course staff can lock a lesson until the student has:
--   * finished the lesson before it (in course order), and/or
--   * passed a quiz from the same course (scored at least its pass mark;
--     for a quiz with no pass mark, submitted it).
--
-- A locked lesson is hidden from the student exactly like a lesson that
-- isn't available yet: RLS on lms.lessons returns no row, so its text,
-- video, notes, files and Q&A stay out of reach. lms.locked_lessons lists
-- the titles of a student's locked lessons and what unlocks each, so the
-- course outline can show them with a padlock.
--
-- A quiz that is unpublished or deleted stops counting as a requirement,
-- so students are never stuck behind something they can't take.
-- Students can only record progress on lessons they can see.
-- =====================================================================

alter table lms.lessons
  add column unlock_after_previous boolean not null default false,
  add column unlock_quiz_id uuid references lms.assessments(id) on delete set null;

-- The unlocking quiz must belong to the lesson's course.
create or replace function lms.lesson_check_unlock_quiz()
returns trigger
language plpgsql
security definer
set search_path = public, lms, pg_temp
as $$
begin
  if new.unlock_quiz_id is not null and not exists (
    select 1 from lms.assessments a where a.id = new.unlock_quiz_id and a.course_id = new.course_id
  ) then
    raise exception 'The unlocking quiz must be in the same course';
  end if;
  return new;
end;
$$;
create trigger lessons_check_unlock_quiz before insert or update of unlock_quiz_id, course_id on lms.lessons
  for each row execute function lms.lesson_check_unlock_quiz();

-- Whether the signed-in user has passed a quiz.
create or replace function lms.quiz_passed(p_quiz_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, lms, pg_temp
as $$
  select exists (
    select 1
    from lms.attempts t
    join lms.assessments q on q.id = t.assessment_id
    where t.assessment_id = p_quiz_id
      and t.student_id = auth.uid()
      and (
        (q.pass_mark is null and t.status in ('submitted', 'graded'))
        or (
          q.pass_mark is not null and t.status = 'graded' and t.max_score > 0
          and t.score / t.max_score * 100 >= q.pass_mark
        )
      )
  );
$$;

-- The published, available lesson just before this one in course order
-- (sections by position, then lessons by position), or null for the first.
create or replace function lms.previous_lesson(p_lesson_id uuid)
returns uuid
language sql
stable
security definer
set search_path = public, lms, pg_temp
as $$
  select prev.id
  from lms.lessons cur
  join lms.sections cs on cs.id = cur.section_id
  join lms.lessons prev on prev.course_id = cur.course_id
  join lms.sections ps on ps.id = prev.section_id
  where cur.id = p_lesson_id
    and prev.id <> cur.id
    and prev.is_published
    and (prev.available_from is null or prev.available_from <= now())
    and (ps.position, ps.created_at, prev.position, prev.created_at)
      < (cs.position, cs.created_at, cur.position, cur.created_at)
  order by ps.position desc, ps.created_at desc, prev.position desc, prev.created_at desc
  limit 1;
$$;

-- What still keeps the signed-in user out of a lesson: 'previous', 'quiz',
-- or null when nothing does. Course staff are never locked out.
create or replace function lms.lesson_lock_reason(p_lesson_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = public, lms, pg_temp
as $$
declare
  v_lesson lms.lessons%rowtype;
  v_prev uuid;
begin
  select * into v_lesson from lms.lessons where id = p_lesson_id;
  if not found or lms.can_manage_course(v_lesson.course_id) then
    return null;
  end if;
  if v_lesson.unlock_after_previous then
    v_prev := lms.previous_lesson(p_lesson_id);
    if v_prev is not null and not exists (
      select 1 from lms.lesson_progress p
      where p.lesson_id = v_prev and p.student_id = auth.uid() and p.completed_at is not null
    ) then
      return 'previous';
    end if;
  end if;
  if v_lesson.unlock_quiz_id is not null
     and exists (select 1 from lms.assessments q where q.id = v_lesson.unlock_quiz_id and q.is_published)
     and not lms.quiz_passed(v_lesson.unlock_quiz_id) then
    return 'quiz';
  end if;
  return null;
end;
$$;

-- Students see a lesson only once it is unlocked.
drop policy lessons_select on lms.lessons;
create policy lessons_select on lms.lessons
  for select using (
    lms.can_manage_course(course_id)
    or (
      lms.can_view_course(course_id)
      and is_published
      and (available_from is null or available_from <= now())
      and (
        (not unlock_after_previous and unlock_quiz_id is null)
        or lms.lesson_lock_reason(id) is null
      )
    )
  );

-- Published, available lessons the signed-in user can't open yet, with what
-- unlocks each. Only for courses they can see; never anything for staff.
create or replace function lms.locked_lessons(p_course_ids uuid[])
returns table (
  id uuid,
  course_id uuid,
  section_id uuid,
  kind lms.lesson_kind,
  title text,
  "position" integer,
  duration_seconds integer,
  created_at timestamptz,
  reason text,
  previous_title text,
  quiz_id uuid,
  quiz_title text
)
language sql
stable
security definer
set search_path = public, lms, pg_temp
as $$
  select l.id, l.course_id, l.section_id, l.kind, l.title, l.position, l.duration_seconds, l.created_at,
         r.reason,
         (select p.title from lms.lessons p where p.id = lms.previous_lesson(l.id)),
         q.id, q.title
  from lms.lessons l
  cross join lateral (select lms.lesson_lock_reason(l.id) as reason) r
  left join lms.assessments q on q.id = l.unlock_quiz_id and r.reason = 'quiz'
  where l.course_id = any(p_course_ids)
    and auth.uid() is not null
    and lms.can_view_course(l.course_id)
    and not lms.can_manage_course(l.course_id)
    and l.is_published
    and (l.available_from is null or l.available_from <= now())
    and (l.unlock_after_previous or l.unlock_quiz_id is not null)
    and r.reason is not null;
$$;

-- Progress can only be recorded on lessons the student can see (RLS on
-- lms.lessons applies inside these checks).
drop policy lesson_progress_insert_own on lms.lesson_progress;
create policy lesson_progress_insert_own on lms.lesson_progress
  for insert with check (
    student_id = auth.uid()
    and lms.can_view_course(course_id)
    and exists (select 1 from lms.lessons l where l.id = lesson_id)
  );
drop policy lesson_progress_update_own on lms.lesson_progress;
create policy lesson_progress_update_own on lms.lesson_progress
  for update using (student_id = auth.uid())
  with check (
    student_id = auth.uid()
    and lms.can_view_course(course_id)
    and exists (select 1 from lms.lessons l where l.id = lesson_id)
  );

revoke all on function lms.lesson_check_unlock_quiz(), lms.quiz_passed(uuid), lms.previous_lesson(uuid),
  lms.lesson_lock_reason(uuid), lms.locked_lessons(uuid[]) from public, anon, authenticated;
grant execute on function lms.quiz_passed(uuid), lms.lesson_lock_reason(uuid), lms.locked_lessons(uuid[]) to authenticated;
