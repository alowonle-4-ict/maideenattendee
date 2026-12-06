-- =====================================================================
-- Maideen LMS: upvotes and best answers in lesson Q&A.
--
-- Anyone who can view the course upvotes helpful replies (one vote each,
-- not on their own reply). Votes are private: users see only their own,
-- and everyone sees the count, which the database keeps.
--
-- The person who asked, or course staff, can mark one reply as the best
-- answer. It's shown first under the question and marks the question
-- answered. Deleting that reply clears it.
-- =====================================================================

alter table lms.discussion_replies add column vote_count integer not null default 0;
alter table lms.discussion_questions
  add column best_reply_id uuid references lms.discussion_replies(id) on delete set null;

create table lms.discussion_votes (
  reply_id uuid not null references lms.discussion_replies(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (reply_id, user_id)
);
create index discussion_votes_user_idx on lms.discussion_votes (user_id);

-- The voter is the signed-in user, the course comes from the reply, and
-- nobody upvotes their own reply.
create or replace function lms.discussion_vote_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public, lms, pg_temp
as $$
declare
  v_reply lms.discussion_replies%rowtype;
begin
  select * into v_reply from lms.discussion_replies where id = new.reply_id;
  if not found then
    raise exception 'Reply not found';
  end if;
  if auth.uid() is not null then
    new.user_id := auth.uid();
  end if;
  if v_reply.author_id = new.user_id then
    raise exception 'You can''t upvote your own reply';
  end if;
  new.course_id := v_reply.course_id;
  return new;
end;
$$;
create trigger discussion_votes_before_insert before insert on lms.discussion_votes
  for each row execute function lms.discussion_vote_before_insert();

create or replace function lms.discussion_vote_after_change()
returns trigger
language plpgsql
security definer
set search_path = public, lms, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    update lms.discussion_replies set vote_count = vote_count + 1 where id = new.reply_id;
    return new;
  end if;
  update lms.discussion_replies set vote_count = greatest(vote_count - 1, 0) where id = old.reply_id;
  return old;
end;
$$;
create trigger discussion_votes_after_insert after insert on lms.discussion_votes
  for each row execute function lms.discussion_vote_after_change();
create trigger discussion_votes_after_delete after delete on lms.discussion_votes
  for each row execute function lms.discussion_vote_after_change();

-- ------------------------------------------------- best answer (question update rules)
create or replace function lms.discussion_question_before_update()
returns trigger
language plpgsql
security definer
set search_path = public, lms, pg_temp
as $$
declare
  v_allowed boolean := auth.uid() is null or auth.uid() = old.author_id or lms.can_manage_course(old.course_id);
begin
  -- Clearing needs no check: direct updates are limited to the asker and
  -- staff by RLS, and deleting the chosen reply clears it for anyone.
  if new.best_reply_id is distinct from old.best_reply_id then
    if new.best_reply_id is not null then
      if not v_allowed then
        raise exception 'Only the person who asked, or course staff, can choose the best answer';
      end if;
      if not exists (select 1 from lms.discussion_replies where id = new.best_reply_id and question_id = old.id) then
        raise exception 'That reply isn''t on this question';
      end if;
      new.is_answered := true;
    end if;
  end if;
  if new.is_answered is distinct from old.is_answered then
    if not v_allowed then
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

-- ---------------------------------------------------------------- privileges
alter table lms.discussion_votes enable row level security;
revoke all on lms.discussion_votes from anon, authenticated;
grant select, delete on lms.discussion_votes to authenticated;
grant insert (reply_id) on lms.discussion_votes to authenticated;
grant all on lms.discussion_votes to service_role;
grant update (best_reply_id) on lms.discussion_questions to authenticated;

create policy discussion_votes_select on lms.discussion_votes
  for select using (user_id = auth.uid());
-- Vote on a reply you can see (lms.discussion_replies RLS applies to the subquery).
create policy discussion_votes_insert on lms.discussion_votes
  for insert with check (
    user_id = auth.uid()
    and lms.can_view_course(course_id)
    and exists (select 1 from lms.discussion_replies r where r.id = reply_id)
  );
create policy discussion_votes_delete on lms.discussion_votes
  for delete using (user_id = auth.uid());

revoke all on function lms.discussion_vote_before_insert(), lms.discussion_vote_after_change() from public, anon, authenticated;
