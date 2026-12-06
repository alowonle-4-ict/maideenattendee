-- =====================================================================
-- Maideen LMS: course announcements.
--
-- Course staff post announcements (a title and a formatted message) to
-- everyone who can view the course; they can pin one to keep it at the
-- top, edit it, or delete it. Students read them on the course page.
--
-- Who posted is set by the database, never by the client: author_id is the
-- signed-in user and author_name is copied from their profile (students
-- can't read staff profiles, so the name is stored on the post). The LMS
-- server cleans the HTML before saving.
-- =====================================================================

create table lms.announcements (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  author_id uuid references public.profiles(id) on delete set null,
  author_name text not null default '',
  title text not null check (char_length(btrim(title)) between 1 and 200),
  body text not null default '' check (char_length(body) <= 50000),
  is_pinned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index announcements_course_idx on lms.announcements (course_id, is_pinned desc, created_at desc);

create trigger announcements_updated_at before update on lms.announcements
  for each row execute function public.set_updated_at();

create or replace function lms.announcement_before_insert()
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
  if auth.uid() is not null then
    new.author_id := auth.uid();
    new.author_name := coalesce((select nullif(btrim(full_name), '') from public.profiles where id = auth.uid()), 'Course staff');
  end if;
  new.title := btrim(new.title);
  return new;
end;
$$;
create trigger announcements_before_insert before insert on lms.announcements
  for each row execute function lms.announcement_before_insert();

-- ---------------------------------------------------------------- privileges
alter table lms.announcements enable row level security;

revoke all on lms.announcements from anon, authenticated;
grant select, delete on lms.announcements to authenticated;
grant insert (course_id, title, body, is_pinned) on lms.announcements to authenticated;
grant update (title, body, is_pinned) on lms.announcements to authenticated;
grant all on lms.announcements to service_role;

create policy announcements_select on lms.announcements
  for select using (lms.can_view_course(course_id));
create policy announcements_insert on lms.announcements
  for insert with check (lms.can_manage_course(course_id));
create policy announcements_update on lms.announcements
  for update using (lms.can_manage_course(course_id)) with check (lms.can_manage_course(course_id));
create policy announcements_delete on lms.announcements
  for delete using (lms.can_manage_course(course_id));

revoke all on function lms.announcement_before_insert() from public, anon, authenticated;
