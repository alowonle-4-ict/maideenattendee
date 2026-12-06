-- =====================================================================
-- Maideen LMS: storage for images placed in lesson text.
--
-- Public read (students' browsers load the images directly), images only,
-- up to 5 MB each. No upload policy is created: uploads go through the LMS
-- server, which checks the uploader manages the course and then writes with
-- the service role. Files are stored under <institution_id>/<course_id>/.
-- =====================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'lms-lesson-media',
  'lms-lesson-media',
  true,
  5242880,
  array['image/png', 'image/jpeg', 'image/gif', 'image/webp']
)
on conflict (id) do update
set public = true,
    file_size_limit = 5242880,
    allowed_mime_types = array['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
