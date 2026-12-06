-- =====================================================================
-- Maideen LMS: email notifications for announcements and messages.
--
-- When course staff post an announcement (and choose to email it) or send
-- a private message, the LMS server emails each student through Resend.
-- Students can turn each kind off, signed in or from the one-click
-- unsubscribe link in every email.
--
-- lms.email_preferences holds one row per user; a missing row means both
-- kinds are on. The table isn't readable directly, because the unsubscribe
-- token in it works without signing in. Users read and change their own
-- settings through my_email_preferences / set_email_preferences. The LMS
-- server (service role) fetches settings and tokens for a list of students
-- with email_settings_for, and applies an unsubscribe link with
-- unsubscribe_email.
-- =====================================================================

create or replace function lms.new_unsubscribe_token()
returns text
language sql
volatile
set search_path = pg_catalog, pg_temp
as $$
  select replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
$$;

create table lms.email_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  announcements boolean not null default true,
  messages boolean not null default true,
  unsubscribe_token text not null unique default lms.new_unsubscribe_token() check (char_length(unsubscribe_token) >= 32),
  updated_at timestamptz not null default now()
);

create trigger email_preferences_updated_at before update on lms.email_preferences
  for each row execute function public.set_updated_at();

alter table lms.email_preferences enable row level security;
revoke all on lms.email_preferences from anon, authenticated;
grant all on lms.email_preferences to service_role;

-- How many students an announcement was emailed to, written by the server.
alter table lms.announcements
  add column emailed_count integer,
  add column emailed_at timestamptz;

-- ------------------------------------------------------------ own settings
create or replace function lms.my_email_preferences()
returns table (announcements boolean, messages boolean)
language sql
stable
security definer
set search_path = public, lms, pg_temp
as $$
  select coalesce(p.announcements, true), coalesce(p.messages, true)
  from (select auth.uid() as uid) me
  left join lms.email_preferences p on p.user_id = me.uid
  where me.uid is not null;
$$;

create or replace function lms.set_email_preferences(p_announcements boolean, p_messages boolean)
returns void
language plpgsql
security definer
set search_path = public, lms, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in first';
  end if;
  insert into lms.email_preferences (user_id, announcements, messages)
  values (auth.uid(), coalesce(p_announcements, true), coalesce(p_messages, true))
  on conflict (user_id) do update
    set announcements = excluded.announcements, messages = excluded.messages;
end;
$$;

-- ------------------------------------------------------------- server only
-- Settings and unsubscribe tokens for these users, creating rows as needed.
create or replace function lms.email_settings_for(p_user_ids uuid[])
returns table (user_id uuid, announcements boolean, messages boolean, unsubscribe_token text)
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
    select p.user_id, p.announcements, p.messages, p.unsubscribe_token
    from lms.email_preferences p
    where p.user_id = any(p_user_ids);
end;
$$;

-- Turns one kind of email off for the token's owner. False if the token is unknown.
create or replace function lms.unsubscribe_email(p_token text, p_kind text)
returns boolean
language plpgsql
security definer
set search_path = public, lms, pg_temp
as $$
begin
  if p_kind not in ('announcements', 'messages', 'all') then
    raise exception 'Unknown email kind';
  end if;
  update lms.email_preferences
     set announcements = case when p_kind in ('announcements', 'all') then false else announcements end,
         messages = case when p_kind in ('messages', 'all') then false else messages end
   where unsubscribe_token = p_token;
  return found;
end;
$$;

revoke all on function lms.new_unsubscribe_token() from public, anon, authenticated;
revoke all on function lms.my_email_preferences() from public, anon;
revoke all on function lms.set_email_preferences(boolean, boolean) from public, anon;
grant execute on function lms.my_email_preferences() to authenticated;
grant execute on function lms.set_email_preferences(boolean, boolean) to authenticated;
revoke all on function lms.email_settings_for(uuid[]) from public, anon, authenticated;
revoke all on function lms.unsubscribe_email(text, text) from public, anon, authenticated;
grant execute on function lms.new_unsubscribe_token() to service_role;
grant execute on function lms.email_settings_for(uuid[]) to service_role;
grant execute on function lms.unsubscribe_email(text, text) to service_role;
