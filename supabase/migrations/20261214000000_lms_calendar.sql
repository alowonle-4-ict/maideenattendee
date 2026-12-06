-- =====================================================================
-- Maideen LMS: course calendar and a private calendar-app feed.
--
-- lms.calendar_events(from, to) lists, for the signed-in user, every dated
-- item in courses they can see: assignment due dates, quiz opening and
-- closing times, and live classes. Only published assignments and quizzes
-- are listed, so lecturers see the same dates their students do. Visibility
-- is decided by lms.can_view_course, exactly as RLS does elsewhere.
--
-- Calendar apps (Google Calendar, phones) can't sign in, so each user may
-- create a private feed link holding a random token. lms.calendar_feed(token)
-- is callable only by the LMS server (service role); it finds the token's
-- owner and returns that user's events, using the same visibility checks
-- with the owner as the current user for the rest of the transaction.
-- Resetting the link makes the old one stop working.
-- =====================================================================

create table lms.calendar_feeds (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  token text not null unique check (char_length(token) >= 32),
  created_at timestamptz not null default now()
);

alter table lms.calendar_feeds enable row level security;
-- No direct access for users: they go through the functions below.
revoke all on lms.calendar_feeds from anon, authenticated;
grant all on lms.calendar_feeds to service_role;

-- 64 hex characters (two random UUIDs, 244 random bits).
create or replace function lms.new_calendar_token()
returns text
language sql
volatile
as $$
  select replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
$$;

-- The signed-in user's feed token, created on first use.
create or replace function lms.my_calendar_token()
returns text
language plpgsql
volatile
security definer
set search_path = public, lms, pg_temp
as $$
declare
  v_token text;
begin
  if auth.uid() is null then
    raise exception 'Sign in first';
  end if;
  select token into v_token from lms.calendar_feeds where user_id = auth.uid();
  if v_token is null then
    insert into lms.calendar_feeds (user_id, token)
    values (auth.uid(), lms.new_calendar_token())
    on conflict (user_id) do nothing;
    select token into v_token from lms.calendar_feeds where user_id = auth.uid();
  end if;
  return v_token;
end;
$$;

-- Replaces the signed-in user's token; the old link stops working.
create or replace function lms.reset_calendar_token()
returns text
language plpgsql
volatile
security definer
set search_path = public, lms, pg_temp
as $$
declare
  v_token text := lms.new_calendar_token();
begin
  if auth.uid() is null then
    raise exception 'Sign in first';
  end if;
  insert into lms.calendar_feeds (user_id, token) values (auth.uid(), v_token)
  on conflict (user_id) do update set token = excluded.token, created_at = now();
  return v_token;
end;
$$;

-- Dated items for the signed-in user between p_from and p_to.
create or replace function lms.calendar_events(p_from timestamptz, p_to timestamptz)
returns table (
  kind text,
  item_id uuid,
  course_id uuid,
  course_code text,
  title text,
  starts_at timestamptz,
  ends_at timestamptz
)
language sql
stable
security definer
set search_path = public, lms, pg_temp
as $$
  with mine as (
    select c.id, c.code from public.courses c
    where auth.uid() is not null and lms.can_view_course(c.id)
  )
  select 'assignment_due', a.id, a.course_id, m.code, a.title, a.due_at, a.due_at
  from lms.assignments a join mine m on m.id = a.course_id
  where a.is_published and a.due_at >= p_from and a.due_at < p_to
  union all
  select 'quiz_opens', q.id, q.course_id, m.code, q.title, q.opens_at, q.opens_at
  from lms.assessments q join mine m on m.id = q.course_id
  where q.is_published and q.opens_at >= p_from and q.opens_at < p_to
  union all
  select 'quiz_closes', q.id, q.course_id, m.code, q.title, q.closes_at, q.closes_at
  from lms.assessments q join mine m on m.id = q.course_id
  where q.is_published and q.closes_at >= p_from and q.closes_at < p_to
  union all
  select 'live_class', l.id, l.course_id, m.code, l.title, l.starts_at,
         l.starts_at + make_interval(mins => l.duration_minutes)
  from lms.live_sessions l join mine m on m.id = l.course_id
  where l.starts_at >= p_from and l.starts_at < p_to
  order by 6, 5;
$$;

-- For the LMS server's feed route only: the feed owner's events, or none
-- for an unknown token.
create or replace function lms.calendar_feed(p_token text, p_from timestamptz, p_to timestamptz)
returns table (
  kind text,
  item_id uuid,
  course_id uuid,
  course_code text,
  title text,
  starts_at timestamptz,
  ends_at timestamptz
)
language plpgsql
volatile
security definer
set search_path = public, lms, pg_temp
as $$
declare
  v_user uuid;
begin
  if p_token is null or char_length(p_token) < 32 then
    return;
  end if;
  select user_id into v_user from lms.calendar_feeds where token = p_token;
  if v_user is null then
    return;
  end if;
  -- Act as the feed's owner for this transaction, so every visibility
  -- check (enrolment, staff role, LMS switched on) applies to them.
  perform set_config('request.jwt.claim.sub', v_user::text, true);
  return query select * from lms.calendar_events(p_from, p_to);
end;
$$;

revoke all on function lms.new_calendar_token(), lms.my_calendar_token(), lms.reset_calendar_token(),
  lms.calendar_events(timestamptz, timestamptz), lms.calendar_feed(text, timestamptz, timestamptz)
  from public, anon, authenticated;
grant execute on function lms.my_calendar_token(), lms.reset_calendar_token(),
  lms.calendar_events(timestamptz, timestamptz) to authenticated;
grant execute on function lms.calendar_feed(text, timestamptz, timestamptz) to service_role;
