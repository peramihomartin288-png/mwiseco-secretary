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

  perform pg_advisory_xact_lock(hashtextextended(v_form_id::text || ':' || v_academic_year, 0));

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
