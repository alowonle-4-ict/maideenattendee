-- ---------------------------------------------------------------------
-- Fix attendance window validation, auto-clamp for open sessions,
-- and add extension / reopening support.
-- ---------------------------------------------------------------------

-- 1. Replace record_attendance with intelligent open-session window clamping:
--    - When status = 'open', never block with OUTSIDE_WINDOW if now() < opens_at
--      (clamps opens_at = now() to tolerate timezone and clock offsets).
--    - When now() > closes_at, automatically update status = 'closed'.
create or replace function public.record_attendance(
  p_session_id uuid,
  p_qr_token text,
  p_client_tx_id uuid default null,
  p_local_scanned_at timestamptz default null,
  p_device_info text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_session public.attendance_sessions%rowtype;
  v_student public.profiles%rowtype;
  v_cred public.student_qr_credentials%rowtype;
  v_course public.courses%rowtype;
  v_settings public.institution_settings%rowtype;
  v_existing public.attendance_records%rowtype;
  v_record public.attendance_records%rowtype;
  v_session_start timestamptz;
  v_is_offline boolean := p_local_scanned_at is not null;
  v_scan_time timestamptz;
  v_status public.attendance_status;
  v_recent_scans integer;
  v_late_after integer := 15;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'code', 'ERROR', 'message', 'Not authenticated.');
  end if;

  select * into v_session from public.attendance_sessions where id = p_session_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'SESSION_NOT_FOUND', 'message', 'Attendance session not found.');
  end if;

  if not (
    public.is_super_admin()
    or (public.belongs_to_institution(v_session.institution_id)
        and (public.current_app_role() = 'institution_admin'
             or (public.current_app_role() = 'lecturer' and v_session.lecturer_id = v_uid)))
  ) then
    return jsonb_build_object('ok', false, 'code', 'NOT_ASSIGNED', 'message', 'You are not assigned to this course.');
  end if;

  if public.current_app_role() = 'lecturer' and not public.is_lecturer_assigned(v_session.course_id) then
    return jsonb_build_object('ok', false, 'code', 'NOT_ASSIGNED', 'message', 'You are not assigned to this course.');
  end if;

  select * into v_settings from public.institution_settings where institution_id = v_session.institution_id;
  if found then
    v_late_after := v_settings.late_after_minutes;
  end if;

  -- Rate limiting: 300 scans per minute per recorder.
  select count(*) into v_recent_scans
  from public.attendance_records
  where recorded_by = v_uid and created_at > now() - interval '1 minute';
  if v_recent_scans > 300 then
    return jsonb_build_object('ok', false, 'code', 'RATE_LIMITED', 'message', 'Too many scans. Please wait a moment.');
  end if;

  -- Idempotency for offline replays.
  if p_client_tx_id is not null then
    select * into v_existing from public.attendance_records where client_transaction_id = p_client_tx_id;
    if found then
      select * into v_student from public.profiles where id = v_existing.student_id;
      return jsonb_build_object(
        'ok', true, 'code', 'DUPLICATE', 'duplicate', true,
        'message', 'This scan has already been synchronized.',
        'student', jsonb_build_object('id', v_student.id, 'full_name', v_student.full_name, 'matric_number', v_student.matric_number),
        'scanned_at', v_existing.scanned_at
      );
    end if;
  end if;

  -- Resolve the opaque QR credential.
  select * into v_cred from public.student_qr_credentials where token = p_qr_token;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'INVALID_QR', 'message', 'This QR code is not recognised.');
  end if;
  if v_cred.status = 'revoked' then
    return jsonb_build_object('ok', false, 'code', 'QR_REVOKED', 'message', 'This QR credential has been revoked.');
  end if;

  select * into v_student from public.profiles where id = v_cred.student_id;
  if not found or not v_student.is_active then
    return jsonb_build_object('ok', false, 'code', 'STUDENT_INACTIVE', 'message', 'This student account is not active.');
  end if;

  if v_student.institution_id is distinct from v_session.institution_id then
    return jsonb_build_object('ok', false, 'code', 'WRONG_INSTITUTION', 'message', 'This student belongs to a different institution.');
  end if;

  select * into v_course from public.courses where id = v_session.course_id;

  if not exists (
    select 1 from public.course_registrations
    where course_id = v_session.course_id
      and student_id = v_student.id
      and status = 'registered'
  ) then
    return jsonb_build_object('ok', false, 'code', 'NOT_REGISTERED', 'message', 'This student is not registered for this course.');
  end if;

  -- Server-authoritative window.
  v_scan_time := coalesce(p_local_scanned_at, now());

  if v_is_offline then
    if v_scan_time < v_session.opens_at or v_scan_time > v_session.closes_at then
      return jsonb_build_object('ok', false, 'code', 'OUTSIDE_WINDOW', 'message', 'Offline scan falls outside the attendance window.');
    end if;
    if now() > v_session.closes_at + interval '24 hours' then
      return jsonb_build_object('ok', false, 'code', 'SESSION_CLOSED', 'message', 'This offline session is too old to synchronize.');
    end if;
    if v_session.status = 'cancelled' then
      return jsonb_build_object('ok', false, 'code', 'SESSION_CLOSED', 'message', 'This attendance session was cancelled.');
    end if;
  else
    if v_session.status in ('paused', 'closed', 'cancelled') then
      return jsonb_build_object('ok', false, 'code', 'SESSION_CLOSED', 'message', 'Attendance is not open for this session.');
    end if;

    -- If the session is already explicitly open, clamp opens_at if it was in the future due to timezone/clock differences.
    if v_session.status = 'open' and now() < v_session.opens_at then
      update public.attendance_sessions set opens_at = now() where id = v_session.id;
      v_session.opens_at := now();
    elsif v_session.status <> 'open' and now() < v_session.opens_at then
      return jsonb_build_object('ok', false, 'code', 'OUTSIDE_WINDOW', 'message', 'Attendance has not opened yet.');
    end if;

    if now() > v_session.closes_at then
      -- Mark closed so UI status matches reality
      update public.attendance_sessions
      set status = 'closed', closed_at = coalesce(closed_at, now())
      where id = v_session.id and status = 'open';
      return jsonb_build_object('ok', false, 'code', 'SESSION_CLOSED', 'message', 'Attendance has closed for this session (time window expired).');
    end if;

    if v_session.status = 'scheduled' then
      update public.attendance_sessions
      set status = 'open', opened_at = coalesce(opened_at, now())
      where id = v_session.id and status = 'scheduled';
    end if;
  end if;

  v_status := case
    when v_scan_time > v_session.opens_at + make_interval(mins => v_late_after) then 'late'::public.attendance_status
    else 'present'::public.attendance_status
  end;

  insert into public.attendance_records (
    institution_id, attendance_session_id, student_id, course_id,
    recorded_by, status, method, scanned_at, local_scanned_at,
    client_transaction_id, sync_source, device_info, is_verified
  ) values (
    v_session.institution_id, v_session.id, v_student.id, v_session.course_id,
    v_uid, v_status, 'qr', now(), p_local_scanned_at,
    p_client_tx_id, case when v_is_offline then 'offline'::public.sync_source else 'online'::public.sync_source end,
    p_device_info, true
  )
  on conflict (attendance_session_id, student_id) do nothing
  returning * into v_record;

  if v_record.id is null then
    select * into v_existing from public.attendance_records
    where attendance_session_id = v_session.id and student_id = v_student.id;
    return jsonb_build_object(
      'ok', true, 'code', 'DUPLICATE', 'duplicate', true,
      'message', v_student.full_name || ' has already been marked ' || v_existing.status || '.',
      'student', jsonb_build_object('id', v_student.id, 'full_name', v_student.full_name, 'matric_number', v_student.matric_number),
      'scanned_at', v_existing.scanned_at
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'code', 'SUCCESS',
    'record_id', v_record.id,
    'status', v_record.status,
    'scanned_at', v_record.scanned_at,
    'message', case when v_status = 'late' then 'Marked late' else 'Marked present' end,
    'student', jsonb_build_object('id', v_student.id, 'full_name', v_student.full_name, 'matric_number', v_student.matric_number),
    'course', jsonb_build_object('id', v_course.id, 'code', v_course.code, 'title', v_course.title)
  );
end;
$$;

-- 2. Upgrade open_attendance_session so that reopening or resuming an expired session
--    automatically extends closes_at to at least 1 hour from now:
create or replace function public.open_attendance_session(p_session_id uuid, p_action text default 'open')
returns public.attendance_sessions
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_session public.attendance_sessions%rowtype;
  v_role public.app_role;
begin
  select * into v_session from public.attendance_sessions where id = p_session_id;
  if not found then
    raise exception 'Session not found';
  end if;

  v_role := public.current_app_role();

  if not (
    public.is_super_admin()
    or public.is_institution_admin(v_session.institution_id)
    or (v_role = 'lecturer' and v_session.lecturer_id = auth.uid())
  ) then
    raise exception 'Not authorized';
  end if;

  if v_role = 'lecturer' and not public.is_lecturer_assigned(v_session.course_id) then
    raise exception 'You are not assigned to this course';
  end if;

  if p_action = 'open' then
    update public.attendance_sessions
    set status = 'open',
        opened_at = coalesce(opened_at, now()),
        closed_at = null,
        opens_at = least(opens_at, now()),
        closes_at = case when closes_at <= now() then now() + interval '1 hour' else closes_at end
    where id = p_session_id returning * into v_session;
  elsif p_action = 'pause' then
    update public.attendance_sessions
    set status = 'paused'
    where id = p_session_id and status = 'open' returning * into v_session;
  elsif p_action = 'resume' then
    update public.attendance_sessions
    set status = 'open',
        closed_at = null,
        opens_at = least(opens_at, now()),
        closes_at = case when closes_at <= now() then now() + interval '1 hour' else closes_at end
    where id = p_session_id and status = 'paused' returning * into v_session;
  elsif p_action = 'close' then
    update public.attendance_sessions
    set status = 'closed', closed_at = now()
    where id = p_session_id returning * into v_session;
  elsif p_action = 'cancel' then
    update public.attendance_sessions
    set status = 'cancelled', closed_at = now()
    where id = p_session_id returning * into v_session;
  else
    raise exception 'Unknown action %', p_action;
  end if;

  if v_session.id is null then
    raise exception 'Action % is not valid for current session status', p_action;
  end if;

  return v_session;
end;
$$;

-- 3. Function to extend attendance sessions by given minutes:
create or replace function public.extend_attendance_session(p_session_id uuid, p_minutes integer default 30)
returns public.attendance_sessions
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_session public.attendance_sessions%rowtype;
  v_role public.app_role;
  v_base timestamptz;
begin
  select * into v_session from public.attendance_sessions where id = p_session_id;
  if not found then
    raise exception 'Session not found';
  end if;

  v_role := public.current_app_role();

  if not (
    public.is_super_admin()
    or public.is_institution_admin(v_session.institution_id)
    or (v_role = 'lecturer' and v_session.lecturer_id = auth.uid())
  ) then
    raise exception 'Not authorized';
  end if;

  if v_role = 'lecturer' and not public.is_lecturer_assigned(v_session.course_id) then
    raise exception 'You are not assigned to this course';
  end if;

  v_base := greatest(now(), v_session.closes_at);

  update public.attendance_sessions
  set closes_at = v_base + (p_minutes || ' minutes')::interval,
      opens_at = least(opens_at, now()),
      status = 'open',
      closed_at = null
  where id = p_session_id returning * into v_session;

  return v_session;
end;
$$;

grant execute on function public.extend_attendance_session(uuid, integer) to authenticated;
