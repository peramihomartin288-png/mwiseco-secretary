-- Publish a timetable and archive its previous published version atomically.
-- The advisory lock serializes publishes for the same form and academic year.
create or replace function public.publish_timetable_atomic(p_timetable_id uuid)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_form_id uuid;
  v_academic_year text;
  v_status text;
  v_published_id uuid;
begin
  select form_id, academic_year, status
    into v_form_id, v_academic_year, v_status
    from public.timetables
   where id = p_timetable_id
   for update;

  if v_form_id is null then
    raise exception 'Draft ya ratiba haijapatikana';
  end if;
  if v_status <> 'draft' then
    raise exception 'Ratiba hii si Draft inayoweza kuchapishwa';
  end if;

  -- Serialize all publications in the same academic year so two forms cannot
  -- pass the cross-form teacher-conflict check at the same time.
  perform pg_advisory_xact_lock(hashtextextended('timetable-publish:' || v_academic_year, 0));

  if exists (
    select 1
      from public.timetable_slots draft_slot
      join public.timetables draft_parent on draft_parent.id = draft_slot.timetable_id
      join public.timetable_slots published_slot
        on published_slot.day_of_week = draft_slot.day_of_week
       and published_slot.period_no = draft_slot.period_no
      join public.timetables published_parent on published_parent.id = published_slot.timetable_id
     where draft_slot.timetable_id = p_timetable_id
       and coalesce(draft_slot.slot_type, 'lesson') = 'lesson'
       and coalesce(published_slot.slot_type, 'lesson') = 'lesson'
       and published_parent.status = 'published'
       and published_parent.academic_year = v_academic_year
       and published_parent.form_id <> v_form_id
       and (
         (draft_slot.teacher_profile_id is not null and
          draft_slot.teacher_profile_id = published_slot.teacher_profile_id)
         or exists (
           select 1
             from regexp_split_to_table(lower(trim(coalesce(draft_slot.teacher_name, ''))), '\\s*/\\s*|\\s*&\\s*|\\s+and\\s+') draft_teacher(name)
             join regexp_split_to_table(lower(trim(coalesce(published_slot.teacher_name, ''))), '\\s*/\\s*|\\s*&\\s*|\\s+and\\s+') published_teacher(name)
               on trim(draft_teacher.name) = trim(published_teacher.name)
            where trim(draft_teacher.name) <> ''
         )
       )
  ) then
    raise exception 'Mgongano wa mwalimu: ratiba nyingine iliyochapishwa tayari inatumia mwalimu huyu katika siku na kipindi hicho';
  end if;

  update public.timetables
     set status = 'archived', updated_at = now()
   where form_id = v_form_id
     and academic_year = v_academic_year
     and status = 'published'
     and id <> p_timetable_id;

  update public.timetables
     set status = 'published', published_at = now(), updated_at = now()
   where id = p_timetable_id
     and status = 'draft'
   returning id into v_published_id;

  if v_published_id is null then
    raise exception 'Draft imebadilika au tayari imechapishwa. Sasisha historia ujaribu tena';
  end if;

  return v_published_id;
end;
$$;

revoke all on function public.publish_timetable_atomic(uuid) from public, anon, authenticated;
grant execute on function public.publish_timetable_atomic(uuid) to service_role;
