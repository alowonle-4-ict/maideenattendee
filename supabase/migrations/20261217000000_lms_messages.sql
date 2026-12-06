-- =====================================================================
-- Maideen LMS: private messages from course staff to students.
--
-- Course staff send a message to one or more students registered for the
-- course (lms.send_message). Each recipient sees it in their inbox and can
-- reply privately: every (message, student) pair is its own conversation
-- between that student and the course staff, so students never see each
-- other's replies or who else received the message.
--
-- Read state: a recipient's read_at clears when staff reply, and
-- staff_unread is set when the student replies, so both sides see what's
-- new. Senders, authors and recipients are set by the database.
-- =====================================================================

create table lms.messages (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  sender_id uuid references public.profiles(id) on delete set null,
  sender_name text not null default '',
  subject text not null check (char_length(btrim(subject)) between 1 and 200),
  body text not null check (char_length(btrim(body)) between 1 and 10000),
  created_at timestamptz not null default now()
);
create index messages_course_idx on lms.messages (course_id, created_at desc);

create table lms.message_recipients (
  message_id uuid not null references lms.messages(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  institution_id uuid not null references public.institutions(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  read_at timestamptz,
  staff_unread boolean not null default false,
  last_activity_at timestamptz not null default now(),
  primary key (message_id, student_id)
);
create index message_recipients_student_idx on lms.message_recipients (student_id, last_activity_at desc);

create table lms.message_replies (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null,
  student_id uuid not null,
  institution_id uuid not null references public.institutions(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  author_id uuid references public.profiles(id) on delete set null,
  author_name text not null default '',
  author_is_staff boolean not null default false,
  body text not null check (char_length(btrim(body)) between 1 and 5000),
  created_at timestamptz not null default now(),
  foreign key (message_id, student_id) references lms.message_recipients (message_id, student_id) on delete cascade
);
create index message_replies_thread_idx on lms.message_replies (message_id, student_id, created_at);

-- ---------------------------------------------------------------- functions
-- Sends a message to the given students; anyone not registered for the
-- course is skipped. Returns the new message's id.
create or replace function lms.send_message(p_course_id uuid, p_subject text, p_body text, p_student_ids uuid[])
returns uuid
language plpgsql
volatile
security definer
set search_path = public, lms, pg_temp
as $$
declare
  v_institution uuid;
  v_id uuid;
  v_count integer;
begin
  if auth.uid() is null or not lms.can_manage_course(p_course_id) then
    raise exception 'Only course staff can send messages';
  end if;
  select institution_id into v_institution from public.courses where id = p_course_id;
  select count(*) into v_count
  from public.course_registrations r
  where r.course_id = p_course_id and r.status = 'registered' and r.student_id = any(p_student_ids);
  if v_count = 0 then
    raise exception 'Choose at least one student registered for this course';
  end if;

  insert into lms.messages (institution_id, course_id, sender_id, sender_name, subject, body)
  values (
    v_institution, p_course_id, auth.uid(),
    coalesce((select nullif(btrim(full_name), '') from public.profiles where id = auth.uid()), 'Course staff'),
    btrim(p_subject), btrim(p_body)
  )
  returning id into v_id;

  insert into lms.message_recipients (message_id, student_id, institution_id, course_id)
  select distinct v_id, r.student_id, v_institution, p_course_id
  from public.course_registrations r
  where r.course_id = p_course_id and r.status = 'registered' and r.student_id = any(p_student_ids);
  return v_id;
end;
$$;

-- The signed-in student opened a message.
create or replace function lms.mark_message_read(p_message_id uuid)
returns void
language sql
volatile
security definer
set search_path = public, lms, pg_temp
as $$
  update lms.message_recipients set read_at = now()
  where message_id = p_message_id and student_id = auth.uid() and read_at is null;
$$;

-- Course staff opened a student's conversation.
create or replace function lms.mark_thread_seen(p_message_id uuid, p_student_id uuid)
returns void
language sql
volatile
security definer
set search_path = public, lms, pg_temp
as $$
  update lms.message_recipients set staff_unread = false
  where message_id = p_message_id and student_id = p_student_id and staff_unread
    and lms.can_manage_course(course_id);
$$;

-- Unread messages for the signed-in student, in courses they can still see.
create or replace function lms.unread_message_count()
returns integer
language sql
stable
security definer
set search_path = public, lms, pg_temp
as $$
  select count(*)::int from lms.message_recipients
  where student_id = auth.uid() and read_at is null and lms.can_view_course(course_id);
$$;

-- Replies: author, staff flag, course and institution set here. Students
-- reply only in their own conversation; staff in any of their course's.
create or replace function lms.message_reply_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public, lms, pg_temp
as $$
declare
  v_recipient lms.message_recipients%rowtype;
begin
  select * into v_recipient from lms.message_recipients
  where message_id = new.message_id and student_id = new.student_id;
  if not found then
    raise exception 'Conversation not found';
  end if;
  new.course_id := v_recipient.course_id;
  new.institution_id := v_recipient.institution_id;
  if auth.uid() is not null then
    new.author_is_staff := lms.can_manage_course(v_recipient.course_id);
    if not new.author_is_staff and (new.student_id <> auth.uid() or not lms.can_view_course(v_recipient.course_id)) then
      raise exception 'Conversation not found';
    end if;
    new.author_id := auth.uid();
    new.author_name := coalesce((select nullif(btrim(full_name), '') from public.profiles where id = auth.uid()), 'Student');
  end if;
  new.body := btrim(new.body);
  return new;
end;
$$;
create trigger message_replies_before_insert before insert on lms.message_replies
  for each row execute function lms.message_reply_before_insert();

-- A staff reply is new for the student; a student reply is new for staff.
create or replace function lms.message_reply_after_insert()
returns trigger
language plpgsql
security definer
set search_path = public, lms, pg_temp
as $$
begin
  update lms.message_recipients
  set read_at = case when new.author_is_staff then null else coalesce(read_at, now()) end,
      staff_unread = not new.author_is_staff,
      last_activity_at = new.created_at
  where message_id = new.message_id and student_id = new.student_id;
  return new;
end;
$$;
create trigger message_replies_after_insert after insert on lms.message_replies
  for each row execute function lms.message_reply_after_insert();

-- ---------------------------------------------------------------- privileges
alter table lms.messages enable row level security;
alter table lms.message_recipients enable row level security;
alter table lms.message_replies enable row level security;

revoke all on lms.messages, lms.message_recipients, lms.message_replies from anon, authenticated;
grant select on lms.messages, lms.message_recipients, lms.message_replies to authenticated;
grant delete on lms.messages to authenticated;
grant insert (message_id, student_id, body) on lms.message_replies to authenticated;
grant all on lms.messages, lms.message_recipients, lms.message_replies to service_role;

-- Staff see their course's messages; a student sees the ones sent to them.
create policy messages_select on lms.messages
  for select using (
    lms.can_manage_course(course_id)
    or (
      lms.can_view_course(course_id)
      and exists (select 1 from lms.message_recipients r where r.message_id = id and r.student_id = auth.uid())
    )
  );
create policy messages_delete on lms.messages
  for delete using (lms.can_manage_course(course_id));

create policy message_recipients_select on lms.message_recipients
  for select using (lms.can_manage_course(course_id) or (student_id = auth.uid() and lms.can_view_course(course_id)));

create policy message_replies_select on lms.message_replies
  for select using (lms.can_manage_course(course_id) or (student_id = auth.uid() and lms.can_view_course(course_id)));
create policy message_replies_insert on lms.message_replies
  for insert with check (
    author_id = auth.uid()
    and (lms.can_manage_course(course_id) or (student_id = auth.uid() and lms.can_view_course(course_id)))
  );

revoke all on function lms.send_message(uuid, text, text, uuid[]), lms.mark_message_read(uuid), lms.mark_thread_seen(uuid, uuid),
  lms.unread_message_count(), lms.message_reply_before_insert(), lms.message_reply_after_insert() from public, anon, authenticated;
grant execute on function lms.send_message(uuid, text, text, uuid[]), lms.mark_message_read(uuid), lms.mark_thread_seen(uuid, uuid),
  lms.unread_message_count() to authenticated;
