create or replace function public.save_timetable_draft(
  p_timetable_id uuid,
  p_form_id uuid,
  p_academic_year text,
  p_streams text[],
  p_created_by_email text,
  p_slots jsonb
) returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id uuid;
begin
  if coalesce(array_length(p_streams, 1), 0) < 2 or array_length(p_streams, 1) > 10 then
    raise exception 'Timetable must contain between 2 and 10 streams';
  end if;

  if p_timetable_id is null then
    insert into public.timetables(form_id, academic_year, stream_count, streams, status, created_by_email)
    values (p_form_id, p_academic_year, array_length(p_streams, 1), p_streams, 'draft', p_created_by_email)
    returning id into v_id;
  else
    update public.timetables
       set form_id = p_form_id,
           academic_year = p_academic_year,
           stream_count = array_length(p_streams, 1),
           streams = p_streams,
           updated_at = now()
     where id = p_timetable_id and status = 'draft'
     returning id into v_id;
    if v_id is null then
      raise exception 'Draft not found or is no longer editable';
    end if;
  end if;

  delete from public.timetable_slots where timetable_id = v_id;

  insert into public.timetable_slots(
    timetable_id, allocation_id, slot_type, activity_name, activity_group_id,
    stream, day_of_week, period_no, start_time, end_time,
    subject_id, subject_name, teacher_profile_id, teacher_name
  )
  select
    v_id, x.allocation_id, coalesce(x.slot_type, 'lesson'), x.activity_name, x.activity_group_id,
    x.stream, x.day_of_week, x.period_no, x.start_time, x.end_time,
    x.subject_id, coalesce(x.subject_name, ''), x.teacher_profile_id, coalesce(x.teacher_name, '')
  from jsonb_to_recordset(coalesce(p_slots, '[]'::jsonb)) as x(
    allocation_id uuid,
    slot_type text,
    activity_name text,
    activity_group_id uuid,
    stream text,
    day_of_week smallint,
    period_no smallint,
    start_time time,
    end_time time,
    subject_id uuid,
    subject_name text,
    teacher_profile_id uuid,
    teacher_name text
  );

  return v_id;
end;
$$;

grant execute on function public.save_timetable_draft(uuid, uuid, text, text[], text, jsonb) to authenticated;
