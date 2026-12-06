-- =====================================================================
-- Maideen LMS: Q&A under each lesson.
--
-- Students enrolled in a course (and its staff) ask questions on a lesson
-- and reply to them. The question's author or course staff can mark it
-- answered; a reply from course staff marks it answered automatically.
--
-- Who wrote a post is set by the database, never by the client: author_id
-- is the signed-in user and author_name / author_is_staff are copied from
-- their profile, so nobody can post as someone else or as a lecturer.
-- Students can't read each other's profiles, which is why the name is
-- stored on the post.
-- =====================================================================

create table lms.discussion_questions (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  lesson_id uuid not null references lms.lessons(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  author_name text not null default '',
  author_is_staff boolean not null default false,
  title text not null check (char_length(btrim(title)) between 3 and 200),
  body text not null default '' check (char_length(body) <= 5000),
  is_answered boolean not null default false,
  answered_at timestamptz,
  reply_count integer not null default 0,
  last_activity_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index discussion_questions_lesson_idx on lms.discussion_questions (lesson_id, last_activity_at desc);
create index discussion_questions_course_idx on lms.discussion_questions (course_id, is_answered, last_activity_at desc);

create table lms.discussion_replies (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  question_id uuid not null references lms.discussion_questions(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  author_name text not null default '',
  author_is_staff boolean not null default false,
  body text not null check (char_length(btrim(body)) between 1 and 5000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index discussion_replies_question_idx on lms.discussion_replies (question_id, created_at);

create trigger discussion_questions_updated_at before update on lms.discussion_questions
  for each row execute function public.set_updated_at();
create trigger discussion_replies_updated_at before update on lms.discussion_replies
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------- authorship
-- Fills in course, institution and author from the lesson / question and
-- the signed-in user, overriding anything the client sent.
create or replace function lms.discussion_question_before_insert()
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
  new.author_id := auth.uid();
  new.author_name := coalesce((select nullif(btrim(full_name), '') from public.profiles where id = auth.uid()), 'Student');
  new.author_is_staff := lms.can_manage_course(v_lesson.course_id);
  new.title := btrim(new.title);
  new.is_answered := false;
  new.answered_at := null;
  new.reply_count := 0;
  new.last_activity_at := now();
  return new;
end;
$$;
create trigger discussion_questions_before_insert before insert on lms.discussion_questions
  for each row execute function lms.discussion_question_before_insert();

create or replace function lms.discussion_reply_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public, lms, pg_temp
as $$
declare
  v_question lms.discussion_questions%rowtype;
begin
  select * into v_question from lms.discussion_questions where id = new.question_id;
  if not found then
    raise exception 'Question not found';
  end if;
  new.course_id := v_question.course_id;
  new.institution_id := v_question.institution_id;
  new.author_id := auth.uid();
  new.author_name := coalesce((select nullif(btrim(full_name), '') from public.profiles where id = auth.uid()), 'Student');
  new.author_is_staff := lms.can_manage_course(v_question.course_id);
  return new;
end;
$$;
create trigger discussion_replies_before_insert before insert on lms.discussion_replies
  for each row execute function lms.discussion_reply_before_insert();

-- Keeps reply counts and activity time current; a staff reply marks the question answered.
create or replace function lms.discussion_reply_after_change()
returns trigger
language plpgsql
security definer
set search_path = public, lms, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    update lms.discussion_questions
    set reply_count = reply_count + 1,
        last_activity_at = now(),
        is_answered = is_answered or new.author_is_staff,
        answered_at = case when not is_answered and new.author_is_staff then now() else answered_at end
    where id = new.question_id;
    return new;
  else
    update lms.discussion_questions
    set reply_count = greatest(reply_count - 1, 0)
    where id = old.question_id;
    return old;
  end if;
end;
$$;
create trigger discussion_replies_after_insert after insert on lms.discussion_replies
  for each row execute function lms.discussion_reply_after_change();
create trigger discussion_replies_after_delete after delete on lms.discussion_replies
  for each row execute function lms.discussion_reply_after_change();

-- Marking answered: only the question's author or course staff, and the time is set here.
create or replace function lms.discussion_question_before_update()
returns trigger
language plpgsql
security definer
set search_path = public, lms, pg_temp
as $$
begin
  if new.is_answered is distinct from old.is_answered then
    if auth.uid() is not null
       and auth.uid() <> old.author_id
       and not lms.can_manage_course(old.course_id) then
      raise exception 'Only the person who asked, or course staff, can change this';
    end if;
    new.answered_at := case when new.is_answered then now() else null end;
  end if;
  if new.title is distinct from old.title or new.body is distinct from old.body then
    new.title := btrim(new.title);
  end if;
  return new;
end;
$$;
create trigger discussion_questions_before_update before update on lms.discussion_questions
  for each row execute function lms.discussion_question_before_update();

-- ---------------------------------------------------------------- privileges
alter table lms.discussion_questions enable row level security;
alter table lms.discussion_replies enable row level security;

-- Clients may only send these columns; everything else is set by the triggers above.
revoke all on lms.discussion_questions, lms.discussion_replies from authenticated;
grant select, delete on lms.discussion_questions, lms.discussion_replies to authenticated;
grant insert (lesson_id, title, body) on lms.discussion_questions to authenticated;
grant update (title, body, is_answered) on lms.discussion_questions to authenticated;
grant insert (question_id, body) on lms.discussion_replies to authenticated;
grant update (body) on lms.discussion_replies to authenticated;
grant all on lms.discussion_questions, lms.discussion_replies to service_role;

-- Read: anyone who can view the course (enrolled students, staff).
create policy discussion_questions_select on lms.discussion_questions
  for select using (lms.can_view_course(course_id));
create policy discussion_replies_select on lms.discussion_replies
  for select using (lms.can_view_course(course_id));

-- Ask: on a lesson you can see (RLS on lms.lessons applies to the subquery).
create policy discussion_questions_insert on lms.discussion_questions
  for insert with check (
    author_id = auth.uid()
    and lms.can_view_course(course_id)
    and exists (select 1 from lms.lessons l where l.id = lesson_id)
  );
-- Reply: to a question you can see.
create policy discussion_replies_insert on lms.discussion_replies
  for insert with check (
    author_id = auth.uid()
    and lms.can_view_course(course_id)
    and exists (select 1 from lms.discussion_questions q where q.id = question_id)
  );

-- Edit / delete: your own posts; course staff can moderate any post in their course.
create policy discussion_questions_update on lms.discussion_questions
  for update using (author_id = auth.uid() or lms.can_manage_course(course_id))
  with check (lms.can_view_course(course_id));
create policy discussion_questions_delete on lms.discussion_questions
  for delete using (author_id = auth.uid() or lms.can_manage_course(course_id));
create policy discussion_replies_update on lms.discussion_replies
  for update using (author_id = auth.uid() or lms.can_manage_course(course_id))
  with check (lms.can_view_course(course_id));
create policy discussion_replies_delete on lms.discussion_replies
  for delete using (author_id = auth.uid() or lms.can_manage_course(course_id));

revoke all on function lms.discussion_question_before_insert(), lms.discussion_reply_before_insert(),
  lms.discussion_reply_after_change(), lms.discussion_question_before_update() from public, anon, authenticated;
