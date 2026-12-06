-- =====================================================================
-- Maideen LMS: due-date reminder emails.
--
-- Once a day the LMS server (a Vercel cron job) asks lms.due_reminders for
-- every registered student with unfinished work due in the next 24 hours:
-- a published assignment they haven't submitted, a published quiz closing
-- that they haven't submitted, or a peer review they haven't written. It
-- emails each student one digest and records what it sent in
-- lms.reminder_log, so a re-run never repeats a reminder.
--
-- Students can turn reminders off like the other emails; this adds a
-- "reminders" kind to email preferences and the unsubscribe link.
-- =====================================================================

alter table lms.email_preferences add column reminders boolean not null default true;

create table lms.reminder_log (
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('assignment', 'quiz', 'peer_review')),
  item_id uuid not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, kind, item_id)
);
create index reminder_log_sent_idx on lms.reminder_log (sent_at);

alter table lms.reminder_log enable row level security;
revoke all on lms.reminder_log from anon, authenticated;
grant all on lms.reminder_log to service_role;

-- ------------------------------------------------- preferences, now with reminders
drop function lms.my_email_preferences();
create function lms.my_email_preferences()
returns table (announcements boolean, messages boolean, reminders boolean)
language sql
stable
security definer
set search_path = public, lms, pg_temp
as $$
  select coalesce(p.announcements, true), coalesce(p.messages, true), coalesce(p.reminders, true)
  from (select auth.uid() as uid) me
  left join lms.email_preferences p on p.user_id = me.uid
  where me.uid is not null;
$$;

drop function lms.set_email_preferences(boolean, boolean);
create function lms.set_email_preferences(p_announcements boolean, p_messages boolean, p_reminders boolean default true)
returns void
language plpgsql
security definer
set search_path = public, lms, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in first';
  end if;
  insert into lms.email_preferences (user_id, announcements, messages, reminders)
  values (auth.uid(), coalesce(p_announcements, true), coalesce(p_messages, true), coalesce(p_reminders, true))
  on conflict (user_id) do update
    set announcements = excluded.announcements, messages = excluded.messages, reminders = excluded.reminders;
end;
$$;

drop function lms.email_settings_for(uuid[]);
create function lms.email_settings_for(p_user_ids uuid[])
returns table (user_id uuid, announcements boolean, messages boolean, reminders boolean, unsubscribe_token text)
language plpgsql
security definer
set search_path = public, lms, pg_temp
as $$
begin
  insert into lms.email_preferences (user_id)
  select distinct u from unnest(coalesce(p_user_ids, '{}')) u
  where exists (select 1 from public.profiles where id = u)
  on conflict do nothing;
  return query
    select p.user_id, p.announcements, p.messages, p.reminders, p.unsubscribe_token
    from lms.email_preferences p
    where p.user_id = any(p_user_ids);
end;
$$;

create or replace function lms.unsubscribe_email(p_token text, p_kind text)
returns boolean
language plpgsql
security definer
set search_path = public, lms, pg_temp
as $$
begin
  if p_kind not in ('announcements', 'messages', 'reminders', 'all') then
    raise exception 'Unknown email kind';
  end if;
  update lms.email_preferences
     set announcements = case when p_kind in ('announcements', 'all') then false else announcements end,
         messages = case when p_kind in ('messages', 'all') then false else messages end,
         reminders = case when p_kind in ('reminders', 'all') then false else reminders end
   where unsubscribe_token = p_token;
  return found;
end;
$$;

-- --------------------------------------------------------------- reminders
-- Unfinished work due in [p_from, p_to) for registered students in courses
-- where the LMS is on, skipping students who turned reminders off and
-- reminders already sent.
create or replace function lms.due_reminders(p_from timestamptz, p_to timestamptz)
returns table (user_id uuid, kind text, item_id uuid, course_id uuid, course_code text, assignment_id uuid, title text, due_at timestamptz)
language sql
stable
security definer
set search_path = public, lms, pg_temp
as $$
  with regs as (
    select r.student_id, c.id as course_id, c.code
    from public.course_registrations r
    join public.courses c on c.id = r.course_id
    where r.status = 'registered' and lms.institution_lms_enabled(c.institution_id)
  ),
  items as (
    select g.student_id as user_id, 'assignment'::text as kind, a.id as item_id, a.course_id, g.code, a.id as assignment_id, a.title, a.due_at
    from lms.assignments a
    join regs g on g.course_id = a.course_id
    where a.is_published and a.due_at >= p_from and a.due_at < p_to
      and not exists (select 1 from lms.assignment_submissions s where s.assignment_id = a.id and s.student_id = g.student_id)
    union all
    select g.student_id, 'quiz', q.id, q.course_id, g.code, null::uuid, q.title, q.closes_at
    from lms.assessments q
    join regs g on g.course_id = q.course_id
    where q.is_published and q.closes_at >= p_from and q.closes_at < p_to
      and not exists (
        select 1 from lms.attempts t
        where t.assessment_id = q.id and t.student_id = g.student_id and t.status in ('submitted', 'graded')
      )
    union all
    select pr.reviewer_id, 'peer_review', pr.assignment_id, s.course_id, c.code, s.assignment_id, a.title, s.due_at
    from lms.peer_review_settings s
    join lms.peer_reviews pr on pr.assignment_id = s.assignment_id
    join lms.assignments a on a.id = s.assignment_id
    join public.courses c on c.id = s.course_id
    where s.due_at >= p_from and s.due_at < p_to and a.is_published
      and lms.institution_lms_enabled(c.institution_id)
    group by pr.reviewer_id, pr.assignment_id, s.course_id, c.code, s.assignment_id, a.title, s.due_at
    having bool_or(pr.submitted_at is null)
  )
  select i.user_id, i.kind, i.item_id, i.course_id, i.code, i.assignment_id, i.title, i.due_at
  from items i
  left join lms.email_preferences p on p.user_id = i.user_id
  where coalesce(p.reminders, true)
    and not exists (select 1 from lms.reminder_log l where l.user_id = i.user_id and l.kind = i.kind and l.item_id = i.item_id)
  order by i.user_id, i.due_at;
$$;

revoke all on function lms.my_email_preferences() from public, anon;
revoke all on function lms.set_email_preferences(boolean, boolean, boolean) from public, anon;
grant execute on function lms.my_email_preferences() to authenticated;
grant execute on function lms.set_email_preferences(boolean, boolean, boolean) to authenticated;
revoke all on function lms.email_settings_for(uuid[]) from public, anon, authenticated;
revoke all on function lms.unsubscribe_email(text, text) from public, anon, authenticated;
revoke all on function lms.due_reminders(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function lms.email_settings_for(uuid[]) to service_role;
grant execute on function lms.unsubscribe_email(text, text) to service_role;
grant execute on function lms.due_reminders(timestamptz, timestamptz) to service_role;
