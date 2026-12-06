-- =====================================================================
-- Maideen LMS: course badges.
--
-- Badges are worked out by the LMS server from a student's own progress
-- (first lesson, finishing a section, finishing the course, passing every
-- quiz, handing every assignment in on time). Once earned, the server
-- stores it here with the date it was earned, so it stays earned even if
-- the course changes later.
--
-- Only the server (service role) writes badges, so nobody can award
-- themselves one. Students read their own; course staff read their
-- course's.
-- =====================================================================

create table lms.badges_earned (
  user_id uuid not null references public.profiles(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  badge_key text not null check (char_length(badge_key) between 1 and 80),
  title text not null check (char_length(title) between 1 and 160),
  earned_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  primary key (user_id, course_id, badge_key)
);
create index badges_earned_course_idx on lms.badges_earned (course_id);
create index badges_earned_user_idx on lms.badges_earned (user_id, earned_at desc);

alter table lms.badges_earned enable row level security;
revoke all on lms.badges_earned from anon, authenticated;
grant select on lms.badges_earned to authenticated;
grant all on lms.badges_earned to service_role;

create policy badges_earned_select on lms.badges_earned
  for select using (user_id = auth.uid() or lms.can_manage_course(course_id));
