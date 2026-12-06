-- =====================================================================
-- Maideen LMS: gradebook settings.
--
-- Each course's total is a weighted mix of its quizzes and assignments,
-- set by course staff (default 50/50, always adding up to 100). Staff can
-- also hide the gradebook from students until they're ready to release it;
-- students still see each quiz score and assignment mark on its own page.
-- Written by course managers under the existing course_settings policies.
-- =====================================================================

alter table lms.course_settings
  add column if not exists quiz_weight numeric(5, 2) not null default 50
    check (quiz_weight between 0 and 100),
  add column if not exists assignment_weight numeric(5, 2) not null default 50
    check (assignment_weight between 0 and 100),
  add column if not exists grades_visible boolean not null default true;

alter table lms.course_settings
  add constraint course_settings_grade_weights_total check (quiz_weight + assignment_weight = 100);
