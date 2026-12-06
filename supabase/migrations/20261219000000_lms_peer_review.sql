-- =====================================================================
-- Maideen LMS: anonymous peer review of assignment submissions.
--
-- Course staff turn peer review on for an assignment with a short rubric
-- (1-10 criteria, each scored 1-5), how many classmates review each piece
-- of work, and an optional review deadline. When submissions are in, staff
-- assign reviewers: lms.assign_peer_reviews shuffles the students who
-- submitted and has each review the next N in the circle, so everyone
-- reviews N and is reviewed N times, never their own.
--
-- Reviews are anonymous both ways. Reviewers see the work (files and
-- comment) through my_peer_review_tasks and a file policy, never the
-- author's id or name; authors see the scores and comments on their work
-- through my_peer_feedback, never who wrote them. Course staff see
-- everything, with names, to moderate. Peer scores don't change the mark.
-- =====================================================================

create table lms.peer_review_settings (
  assignment_id uuid primary key references lms.assignments(id) on delete cascade,
  institution_id uuid not null references public.institutions(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  criteria text[] not null check (cardinality(criteria) between 1 and 10),
  reviews_per_student integer not null default 2 check (reviews_per_student between 1 and 5),
  due_at timestamptz,
  assigned_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table lms.peer_reviews (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  -- Turning peer review off (deleting the settings) removes its reviews.
  assignment_id uuid not null references lms.peer_review_settings(assignment_id) on delete cascade,
  submission_id uuid not null references lms.assignment_submissions(id) on delete cascade,
  reviewer_id uuid not null references public.profiles(id) on delete cascade,
  scores smallint[],
  comment text check (char_length(comment) <= 5000),
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (submission_id, reviewer_id)
);
create index peer_reviews_assignment_idx on lms.peer_reviews (assignment_id, reviewer_id);

create trigger peer_review_settings_updated_at before update on lms.peer_review_settings
  for each row execute function public.set_updated_at();
create trigger peer_reviews_updated_at before update on lms.peer_reviews
  for each row execute function public.set_updated_at();

-- Settings take their course from the assignment; criteria are trimmed and
-- frozen once anyone has submitted a review.
create or replace function lms.peer_review_settings_before_write()
returns trigger
language plpgsql
security definer
set search_path = public, lms, pg_temp
as $$
declare
  v_clean text[];
begin
  if tg_op = 'INSERT' then
    select institution_id, course_id into new.institution_id, new.course_id
    from lms.assignments where id = new.assignment_id;
    if new.course_id is null then
      raise exception 'Assignment not found';
    end if;
    new.assigned_at := null;
  end if;
  select coalesce(array_agg(btrim(c) order by ord), '{}') into v_clean
  from unnest(new.criteria) with ordinality as t(c, ord)
  where btrim(coalesce(c, '')) <> '';
  if cardinality(v_clean) not between 1 and 10 then
    raise exception 'Add between 1 and 10 criteria';
  end if;
  if exists (select 1 from unnest(v_clean) c where char_length(c) > 200) then
    raise exception 'Keep each criterion under 200 characters';
  end if;
  new.criteria := v_clean;
  if tg_op = 'UPDATE' and new.criteria is distinct from old.criteria
     and exists (select 1 from lms.peer_reviews where assignment_id = old.assignment_id and submitted_at is not null) then
    raise exception 'Reviews have started, so the criteria can no longer change';
  end if;
  return new;
end;
$$;
create trigger peer_review_settings_before_write before insert or update on lms.peer_review_settings
  for each row execute function lms.peer_review_settings_before_write();

-- Reviewers fill in their own review, before the review deadline.
create or replace function lms.peer_review_before_update()
returns trigger
language plpgsql
security definer
set search_path = public, lms, pg_temp
as $$
declare
  v_settings lms.peer_review_settings%rowtype;
begin
  if auth.uid() is null then
    return new;
  end if;
  if auth.uid() <> old.reviewer_id then
    raise exception 'Only the reviewer can write this review';
  end if;
  select * into v_settings from lms.peer_review_settings where assignment_id = old.assignment_id;
  if not found then
    raise exception 'Peer review is off for this assignment';
  end if;
  if v_settings.due_at is not null and now() > v_settings.due_at then
    raise exception 'The review deadline has passed';
  end if;
  if new.scores is null or cardinality(new.scores) <> cardinality(v_settings.criteria)
     or exists (select 1 from unnest(new.scores) s where s is null or s not between 1 and 5) then
    raise exception 'Score every criterion from 1 to 5';
  end if;
  new.comment := btrim(coalesce(new.comment, ''));
  if char_length(new.comment) < 1 then
    raise exception 'Write a comment for your classmate';
  end if;
  new.submitted_at := now();
  return new;
end;
$$;
create trigger peer_reviews_before_update before update on lms.peer_reviews
  for each row execute function lms.peer_review_before_update();

-- ---------------------------------------------------------------- allocation
-- Course staff assign reviewers. Re-running reshuffles everyone, so it's
-- only allowed until the first review is submitted.
create or replace function lms.assign_peer_reviews(p_assignment_id uuid)
returns integer
language plpgsql
security definer
set search_path = public, lms, pg_temp
as $$
declare
  v_settings lms.peer_review_settings%rowtype;
  v_subs uuid[];
  v_students uuid[];
  v_n integer;
  v_k integer;
begin
  select * into v_settings from lms.peer_review_settings where assignment_id = p_assignment_id;
  if not found or not lms.can_manage_course(v_settings.course_id) then
    raise exception 'Peer review is off for this assignment';
  end if;
  if exists (select 1 from lms.peer_reviews where assignment_id = p_assignment_id and submitted_at is not null) then
    raise exception 'Reviews have started, so reviewers can no longer be reassigned';
  end if;
  select array_agg(id order by r), array_agg(student_id order by r) into v_subs, v_students
  from (select id, student_id, random() as r from lms.assignment_submissions where assignment_id = p_assignment_id) s;
  v_n := coalesce(cardinality(v_subs), 0);
  if v_n < 2 then
    raise exception 'At least two students must submit before peer review can start';
  end if;
  v_k := least(v_settings.reviews_per_student, v_n - 1);

  delete from lms.peer_reviews where assignment_id = p_assignment_id;
  insert into lms.peer_reviews (institution_id, course_id, assignment_id, submission_id, reviewer_id)
  select v_settings.institution_id, v_settings.course_id, p_assignment_id,
         v_subs[((i - 1 + j) % v_n) + 1], v_students[i]
  from generate_series(1, v_n) i, generate_series(1, v_k) j;
  update lms.peer_review_settings set assigned_at = now() where assignment_id = p_assignment_id;
  return v_n * v_k;
end;
$$;

-- ---------------------------------------------------------------- students
-- The signed-in student's reviews to do: the work (no author), and their review.
create or replace function lms.my_peer_review_tasks(p_assignment_id uuid)
returns table (review_id uuid, submission_id uuid, submission_comment text, scores smallint[], comment text, submitted_at timestamptz)
language sql
stable
security definer
set search_path = public, lms, pg_temp
as $$
  select r.id, r.submission_id, s.comment, r.scores, r.comment, r.submitted_at
  from lms.peer_reviews r
  join lms.assignment_submissions s on s.id = r.submission_id
  where r.assignment_id = p_assignment_id and r.reviewer_id = auth.uid()
  order by r.created_at, r.id;
$$;

-- Finished reviews of the signed-in student's own work, without reviewers.
create or replace function lms.my_peer_feedback(p_assignment_id uuid)
returns table (scores smallint[], comment text, submitted_at timestamptz)
language sql
stable
security definer
set search_path = public, lms, pg_temp
as $$
  select r.scores, r.comment, r.submitted_at
  from lms.peer_reviews r
  join lms.assignment_submissions s on s.id = r.submission_id
  where r.assignment_id = p_assignment_id and s.student_id = auth.uid() and r.submitted_at is not null
  order by r.submitted_at;
$$;

-- ---------------------------------------------------------------- privileges
alter table lms.peer_review_settings enable row level security;
alter table lms.peer_reviews enable row level security;

revoke all on lms.peer_review_settings, lms.peer_reviews from anon, authenticated;
grant select on lms.peer_review_settings, lms.peer_reviews to authenticated;
grant insert (assignment_id, criteria, reviews_per_student, due_at) on lms.peer_review_settings to authenticated;
grant update (criteria, reviews_per_student, due_at) on lms.peer_review_settings to authenticated;
grant delete on lms.peer_review_settings to authenticated;
grant update (scores, comment) on lms.peer_reviews to authenticated;
grant all on lms.peer_review_settings, lms.peer_reviews to service_role;

-- Anyone who can see the assignment sees its rubric (lms.assignments RLS
-- hides drafts from students).
create policy peer_review_settings_select on lms.peer_review_settings
  for select using (exists (select 1 from lms.assignments a where a.id = assignment_id));
create policy peer_review_settings_insert on lms.peer_review_settings
  for insert with check (lms.can_manage_course(course_id));
create policy peer_review_settings_update on lms.peer_review_settings
  for update using (lms.can_manage_course(course_id)) with check (lms.can_manage_course(course_id));
create policy peer_review_settings_delete on lms.peer_review_settings
  for delete using (lms.can_manage_course(course_id));

create policy peer_reviews_select on lms.peer_reviews
  for select using (reviewer_id = auth.uid() or lms.can_manage_course(course_id));
create policy peer_reviews_update on lms.peer_reviews
  for update using (reviewer_id = auth.uid()) with check (reviewer_id = auth.uid());

-- Reviewers can open the files of work they were given to review.
create policy assignment_files_select_reviewer on lms.assignment_files
  for select using (
    exists (select 1 from lms.peer_reviews r where r.submission_id = assignment_files.submission_id and r.reviewer_id = auth.uid())
  );

revoke all on function lms.peer_review_settings_before_write(), lms.peer_review_before_update() from public, anon, authenticated;
revoke all on function lms.assign_peer_reviews(uuid), lms.my_peer_review_tasks(uuid), lms.my_peer_feedback(uuid) from public, anon;
grant execute on function lms.assign_peer_reviews(uuid), lms.my_peer_review_tasks(uuid), lms.my_peer_feedback(uuid) to authenticated;
