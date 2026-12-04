-- ---------------------------------------------------------------------
-- Allow attendance recorded from an online live class (Zoom / Google Meet)
-- through Maideen LMS. Kept in its own migration because a new enum value
-- cannot be used in the same transaction that adds it.
-- ---------------------------------------------------------------------
alter type public.attendance_method add value if not exists 'online';
