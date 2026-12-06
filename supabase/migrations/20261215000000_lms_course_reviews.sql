-- =====================================================================
-- Maideen LMS: course ratings and reviews.
--
-- Students enrolled in a course give it 1-5 stars and an optional written
-- review, which they can change or delete. Reviews are anonymous: a
-- student sees only their own review, and course staff see every review's
-- stars and text but never who wrote it (through
-- lms.course_reviews_for_staff). Staff can post one public reply per
-- review, which the reviewer sees under their own review.
--
-- Everyone who can see the course sees its average rating and how many
-- ratings it has (lms.course_rating).
-- =====================================================================

create table lms.course_reviews (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  body text check (body is null or char_length(btrim(body)) between 1 and 2000),
  response text check (response is null or char_length(btrim(response)) between 1 and 2000),
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (course_id, student_id)
);
create index course_reviews_course_idx on lms.course_reviews (course_id, updated_at desc);

create trigger course_reviews_updated_at before update on lms.course_reviews
  for each row execute function public.set_updated_at();

-- The reviewer is the signed-in user, enrolled in a course they can see;
-- the institution comes from the course.
create or replace function lms.course_review_before_insert()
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
    if not lms.can_view_course(new.course_id) or not public.is_registered_for_course(new.course_id) then
      raise exception 'Only students enrolled in the course can review it';
    end if;
    new.student_id := auth.uid();
  end if;
  new.response := null;
  new.responded_at := null;
  return new;
end;
$$;
create trigger course_reviews_before_insert before insert on lms.course_reviews
  for each row execute function lms.course_review_before_insert();

-- ---------------------------------------------------------------- privileges
alter table lms.course_reviews enable row level security;

revoke all on lms.course_reviews from anon, authenticated;
grant select, delete on lms.course_reviews to authenticated;
grant insert (course_id, rating, body) on lms.course_reviews to authenticated;
grant update (rating, body) on lms.course_reviews to authenticated;
grant all on lms.course_reviews to service_role;

-- A student's own review only, while they can still see the course.
create policy course_reviews_select on lms.course_reviews
  for select using (student_id = auth.uid() and lms.can_view_course(course_id));
create policy course_reviews_insert on lms.course_reviews
  for insert with check (student_id = auth.uid());
create policy course_reviews_update on lms.course_reviews
  for update using (student_id = auth.uid() and lms.can_view_course(course_id))
  with check (student_id = auth.uid());
create policy course_reviews_delete on lms.course_reviews
  for delete using (student_id = auth.uid());

-- ---------------------------------------------------------------- functions
-- Average and spread of ratings, for anyone who can see the course.
create or replace function lms.course_rating(p_course_id uuid)
returns table (average numeric, total integer, stars1 integer, stars2 integer, stars3 integer, stars4 integer, stars5 integer)
language sql
stable
security definer
set search_path = public, lms, pg_temp
as $$
  select round(avg(rating)::numeric, 1), count(*)::int,
         count(*) filter (where rating = 1)::int, count(*) filter (where rating = 2)::int,
         count(*) filter (where rating = 3)::int, count(*) filter (where rating = 4)::int,
         count(*) filter (where rating = 5)::int
  from lms.course_reviews
  where course_id = p_course_id and lms.can_view_course(p_course_id);
$$;

-- Every review of a course, without the reviewer, for course staff.
create or replace function lms.course_reviews_for_staff(p_course_id uuid)
returns table (id uuid, rating smallint, body text, response text, responded_at timestamptz, created_at timestamptz, updated_at timestamptz)
language sql
stable
security definer
set search_path = public, lms, pg_temp
as $$
  select r.id, r.rating, r.body, r.response, r.responded_at, r.created_at, r.updated_at
  from lms.course_reviews r
  where r.course_id = p_course_id and lms.can_manage_course(p_course_id)
  order by r.updated_at desc;
$$;

-- Course staff reply to a review (null or blank removes the reply).
create or replace function lms.respond_to_review(p_review_id uuid, p_response text)
returns boolean
language plpgsql
volatile
security definer
set search_path = public, lms, pg_temp
as $$
declare
  v_course uuid;
  v_text text := nullif(btrim(coalesce(p_response, '')), '');
begin
  select course_id into v_course from lms.course_reviews where id = p_review_id;
  if v_course is null or not lms.can_manage_course(v_course) then
    raise exception 'Review not found';
  end if;
  update lms.course_reviews
  set response = v_text, responded_at = case when v_text is null then null else now() end
  where id = p_review_id;
  return true;
end;
$$;

revoke all on function lms.course_review_before_insert(), lms.course_rating(uuid),
  lms.course_reviews_for_staff(uuid), lms.respond_to_review(uuid, text) from public, anon, authenticated;
grant execute on function lms.course_rating(uuid), lms.course_reviews_for_staff(uuid),
  lms.respond_to_review(uuid, text) to authenticated;
