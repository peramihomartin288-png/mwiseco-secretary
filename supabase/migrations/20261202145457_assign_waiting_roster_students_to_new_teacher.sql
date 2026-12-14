
create or replace function public.assign_waiting_result_requests_to_teacher(p_teacher_id uuid)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_teacher_subject text;
  v_teacher_forms text[];
  v_row record;
  v_assigned integer := 0;
  v_count integer;
begin
  select p.subject,p.forms into v_teacher_subject,v_teacher_forms
  from public.profiles p
  join public.teacher_credentials tc on tc.profile_id=p.id and tc.is_active=true
  where p.id=p_teacher_id;
  if not found then return 0; end if;

  for v_row in
    select rqs.id,rqs.subject_id,rqs.subject_name,rqs.request_id,rr.form
    from public.result_request_subjects rqs
    join public.result_requests rr on rr.id=rqs.request_id
    where rqs.assigned_profile_id is null
      and rqs.subject_id is not null
      and rr.status='open'
      and not exists (
        select 1 from public.result_request_students r
        where r.request_subject_id=rqs.id and r.assigned_profile_id is not null
      )
      and exists (select 1 from unnest(coalesce(v_teacher_forms,'{}'::text[])) f where lower(trim(f))=lower(trim(rr.form)))
      and exists (
        select 1 from regexp_split_to_table(coalesce(v_teacher_subject,''),'[,;|]') s
        where (case when lower(trim(s))='english' then 'english language' else regexp_replace(lower(trim(s)),'\s+',' ','g') end)
          = (case when lower(trim(rqs.subject_name))='english' then 'english language' else regexp_replace(lower(trim(rqs.subject_name)),'\s+',' ','g') end)
      )
    order by rr.created_at,rqs.created_at
    for update of rqs skip locked
  loop
    update public.result_request_subjects set assigned_profile_id=p_teacher_id
    where id=v_row.id and assigned_profile_id is null;
    if found then
      update public.result_request_students set assigned_profile_id=p_teacher_id
      where request_subject_id=v_row.id and assigned_profile_id is null;
      get diagnostics v_count = row_count;
      if v_count > 0 then
        insert into public.teacher_result_progress(request_subject_id,profile_id,students_total,students_entered,status)
        values(v_row.id,p_teacher_id,v_count,0,'in_progress')
        on conflict (request_subject_id,profile_id) do nothing;
        insert into public.teacher_notifications(profile_id,request_id,request_subject_id,title,message)
        values(p_teacher_id,v_row.request_id,v_row.id,'Ombi la matokeo limekupangiwa',
          'Sasa umepangiwa kuingiza matokeo ya '||v_row.subject_name||' — '||v_row.form||'. Jumla ya wanafunzi: '||v_count||'.');
        v_assigned:=v_assigned+1;
      end if;
    end if;
  end loop;
  return v_assigned;
end;
$function$;
revoke all on function public.assign_waiting_result_requests_to_teacher(uuid) from public,anon,authenticated;
