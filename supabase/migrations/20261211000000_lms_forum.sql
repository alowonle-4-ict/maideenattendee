-- =====================================================================
-- Maideen LMS: course discussion forum.
--
-- A course-wide board (lesson Q&A stays under each lesson). Anyone who can
-- view the course, enrolled students and staff, starts threads and replies.
-- Course staff can pin a thread to the top, lock it so no more replies can
-- be added, and remove any thread or reply; authors can edit or delete
-- their own posts.
--
-- Who wrote a post is set by the database, never by the client: author_id
-- is the signed-in user and author_name / author_is_staff are copied from
-- their profile, as in the lesson Q&A.
-- =====================================================================

create table lms.forum_threads (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  author_name text not null default '',
  author_is_staff boolean not null default false,
  title text not null check (char_length(btrim(title)) between 3 and 200),
  body text not null default '' check (char_length(body) <= 10000),
  is_pinned boolean not null default false,
  is_locked boolean not null default false,
  reply_count integer not null default 0,
  last_reply_name text,
  last_activity_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index forum_threads_course_idx on lms.forum_threads (course_id, is_pinned desc, last_activity_at desc);

create table lms.forum_posts (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  thread_id uuid not null references lms.forum_threads(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  author_name text not null default '',
  author_is_staff boolean not null default false,
  body text not null check (char_length(btrim(body)) between 1 and 5000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index forum_posts_thread_idx on lms.forum_posts (thread_id, created_at);

create trigger forum_threads_updated_at before update on lms.forum_threads
  for each row execute function public.set_updated_at();
create trigger forum_posts_updated_at before update on lms.forum_posts
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------- authorship
create or replace function lms.forum_thread_before_insert()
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
  new.author_id := auth.uid();
  new.author_name := coalesce((select nullif(btrim(full_name), '') from public.profiles where id = auth.uid()), 'Student');
  new.author_is_staff := lms.can_manage_course(new.course_id);
  new.title := btrim(new.title);
  new.is_pinned := false;
  new.is_locked := false;
  new.reply_count := 0;
  new.last_reply_name := null;
  new.last_activity_at := now();
  return new;
end;
$$;
create trigger forum_threads_before_insert before insert on lms.forum_threads
  for each row execute function lms.forum_thread_before_insert();

-- Pinning and locking are for course staff only.
create or replace function lms.forum_thread_before_update()
returns trigger
language plpgsql
security definer
set search_path = public, lms, pg_temp
as $$
begin
  if auth.uid() is not null
     and (new.is_pinned is distinct from old.is_pinned or new.is_locked is distinct from old.is_locked)
     and not lms.can_manage_course(old.course_id) then
    raise exception 'Only course staff can pin or lock threads';
  end if;
  new.title := btrim(new.title);
  return new;
end;
$$;
create trigger forum_threads_before_update before update on lms.forum_threads
  for each row execute function lms.forum_thread_before_update();

-- Replies: author set here; a locked thread takes replies from staff only.
create or replace function lms.forum_post_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public, lms, pg_temp
as $$
declare
  v_thread lms.forum_threads%rowtype;
begin
  select * into v_thread from lms.forum_threads where id = new.thread_id;
  if not found then
    raise exception 'Thread not found';
  end if;
  new.course_id := v_thread.course_id;
  new.institution_id := v_thread.institution_id;
  new.author_id := auth.uid();
  new.author_name := coalesce((select nullif(btrim(full_name), '') from public.profiles where id = auth.uid()), 'Student');
  new.author_is_staff := lms.can_manage_course(v_thread.course_id);
  if v_thread.is_locked and not new.author_is_staff then
    raise exception 'This thread is locked';
  end if;
  return new;
end;
$$;
create trigger forum_posts_before_insert before insert on lms.forum_posts
  for each row execute function lms.forum_post_before_insert();

-- Keeps reply counts, the latest replier and activity time current.
create or replace function lms.forum_post_after_change()
returns trigger
language plpgsql
security definer
set search_path = public, lms, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    update lms.forum_threads
    set reply_count = reply_count + 1, last_activity_at = now(), last_reply_name = new.author_name
    where id = new.thread_id;
    return new;
  else
    update lms.forum_threads
    set reply_count = greatest(reply_count - 1, 0)
    where id = old.thread_id;
    return old;
  end if;
end;
$$;
create trigger forum_posts_after_insert after insert on lms.forum_posts
  for each row execute function lms.forum_post_after_change();
create trigger forum_posts_after_delete after delete on lms.forum_posts
  for each row execute function lms.forum_post_after_change();

-- ---------------------------------------------------------------- privileges
alter table lms.forum_threads enable row level security;
alter table lms.forum_posts enable row level security;

revoke all on lms.forum_threads, lms.forum_posts from anon, authenticated;
grant select, delete on lms.forum_threads, lms.forum_posts to authenticated;
grant insert (course_id, title, body) on lms.forum_threads to authenticated;
grant update (title, body, is_pinned, is_locked) on lms.forum_threads to authenticated;
grant insert (thread_id, body) on lms.forum_posts to authenticated;
grant update (body) on lms.forum_posts to authenticated;
grant all on lms.forum_threads, lms.forum_posts to service_role;

create policy forum_threads_select on lms.forum_threads
  for select using (lms.can_view_course(course_id));
create policy forum_posts_select on lms.forum_posts
  for select using (lms.can_view_course(course_id));

create policy forum_threads_insert on lms.forum_threads
  for insert with check (author_id = auth.uid() and lms.can_view_course(course_id));
create policy forum_posts_insert on lms.forum_posts
  for insert with check (
    author_id = auth.uid()
    and lms.can_view_course(course_id)
    and exists (select 1 from lms.forum_threads t where t.id = thread_id)
  );

create policy forum_threads_update on lms.forum_threads
  for update using (author_id = auth.uid() or lms.can_manage_course(course_id))
  with check (lms.can_view_course(course_id));
create policy forum_threads_delete on lms.forum_threads
  for delete using (author_id = auth.uid() or lms.can_manage_course(course_id));
create policy forum_posts_update on lms.forum_posts
  for update using (author_id = auth.uid() or lms.can_manage_course(course_id))
  with check (lms.can_view_course(course_id));
create policy forum_posts_delete on lms.forum_posts
  for delete using (author_id = auth.uid() or lms.can_manage_course(course_id));

revoke all on function lms.forum_thread_before_insert(), lms.forum_thread_before_update(),
  lms.forum_post_before_insert(), lms.forum_post_after_change() from public, anon, authenticated;
