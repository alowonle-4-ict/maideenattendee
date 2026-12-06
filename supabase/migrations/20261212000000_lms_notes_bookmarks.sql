-- =====================================================================
-- Maideen LMS: private lesson notes and bookmarks.
--
-- Anyone who can see a lesson can keep notes on it (optionally at a point
-- in the video) and bookmark it. Both are private: only their owner can
-- read or change them. Not even course staff see them.
--
-- The owner, course and institution are set by the database from the
-- signed-in user and the lesson, never by the client.
-- =====================================================================

create table lms.lesson_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  institution_id uuid not null references public.institutions(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  lesson_id uuid not null references lms.lessons(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 5000),
  video_seconds integer check (video_seconds >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index lesson_notes_user_course_idx on lms.lesson_notes (user_id, course_id, created_at);
create index lesson_notes_lesson_idx on lms.lesson_notes (lesson_id, user_id);

create table lms.lesson_bookmarks (
  user_id uuid not null references public.profiles(id) on delete cascade,
  lesson_id uuid not null references lms.lessons(id) on delete cascade,
  institution_id uuid not null references public.institutions(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, lesson_id)
);
create index lesson_bookmarks_user_course_idx on lms.lesson_bookmarks (user_id, course_id);

create trigger lesson_notes_updated_at before update on lms.lesson_notes
  for each row execute function public.set_updated_at();

-- Owner, course and institution come from the signed-in user and the lesson.
create or replace function lms.lesson_owned_row_before_insert()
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
  new.user_id := coalesce(auth.uid(), new.user_id);
  new.course_id := v_lesson.course_id;
  new.institution_id := v_lesson.institution_id;
  return new;
end;
$$;
create trigger lesson_notes_before_insert before insert on lms.lesson_notes
  for each row execute function lms.lesson_owned_row_before_insert();
create trigger lesson_bookmarks_before_insert before insert on lms.lesson_bookmarks
  for each row execute function lms.lesson_owned_row_before_insert();

-- ---------------------------------------------------------------- privileges
alter table lms.lesson_notes enable row level security;
alter table lms.lesson_bookmarks enable row level security;

revoke all on lms.lesson_notes, lms.lesson_bookmarks from anon, authenticated;
grant select, delete on lms.lesson_notes, lms.lesson_bookmarks to authenticated;
grant insert (lesson_id, body, video_seconds) on lms.lesson_notes to authenticated;
grant update (body, video_seconds) on lms.lesson_notes to authenticated;
grant insert (lesson_id) on lms.lesson_bookmarks to authenticated;
grant all on lms.lesson_notes, lms.lesson_bookmarks to service_role;

-- Only the owner, and only while they can still see the course. New rows
-- need a lesson the user can see (RLS on lms.lessons applies to the subquery).
create policy lesson_notes_select on lms.lesson_notes
  for select using (user_id = auth.uid() and lms.can_view_course(course_id));
create policy lesson_notes_insert on lms.lesson_notes
  for insert with check (
    user_id = auth.uid()
    and lms.can_view_course(course_id)
    and exists (select 1 from lms.lessons l where l.id = lesson_id)
  );
create policy lesson_notes_update on lms.lesson_notes
  for update using (user_id = auth.uid()) with check (user_id = auth.uid() and lms.can_view_course(course_id));
create policy lesson_notes_delete on lms.lesson_notes
  for delete using (user_id = auth.uid());

create policy lesson_bookmarks_select on lms.lesson_bookmarks
  for select using (user_id = auth.uid() and lms.can_view_course(course_id));
create policy lesson_bookmarks_insert on lms.lesson_bookmarks
  for insert with check (
    user_id = auth.uid()
    and lms.can_view_course(course_id)
    and exists (select 1 from lms.lessons l where l.id = lesson_id)
  );
create policy lesson_bookmarks_delete on lms.lesson_bookmarks
  for delete using (user_id = auth.uid());

revoke all on function lms.lesson_owned_row_before_insert() from public, anon, authenticated;
