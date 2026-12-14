
alter table public.teacher_result_progress alter column profile_id drop not null;
alter table public.teacher_result_progress drop constraint if exists teacher_result_progress_status_check;
alter table public.teacher_result_progress add constraint teacher_result_progress_status_check
 check (status = any (array['unassigned'::text,'in_progress'::text,'completed'::text]));

create or replace function public.assign_waiting_result_requests_to_teacher(p_teacher_id uuid)
returns integer
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare
  v_teacher_subject text;
  v_teacher_forms text[];
  v_profile_name text;
  v_row record;
  v_assigned integer := 0;
begin
  select p.subject,p.forms,p.full_name into v_teacher_subject,v_teacher_forms,v_profile_name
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
      and exists (
        select 1 from unnest(coalesce(v_teacher_forms,'{}'::text[])) f
        where lower(trim(f))=lower(trim(rr.form))
      )
      and exists (
        select 1 from regexp_split_to_table(coalesce(v_teacher_subject,''),'[,;|]') s
        where (case when lower(trim(s))='english' then 'english language' else regexp_replace(lower(trim(s)),'\s+',' ','g') end)
          = (case when lower(trim(rqs.subject_name))='english' then 'english language' else regexp_replace(lower(trim(rqs.subject_name)),'\s+',' ','g') end)
      )
    order by rr.created_at,rqs.created_at
    for update of rqs skip locked
  loop
    update public.result_request_subjects
    set assigned_profile_id=p_teacher_id
    where id=v_row.id and assigned_profile_id is null;

    if found then
      insert into public.teacher_result_progress
        (request_subject_id,profile_id,students_total,students_entered,status)
      select v_row.id,p_teacher_id,count(*),0,'in_progress'
      from public.result_request_students where request_subject_id=v_row.id
      on conflict (request_subject_id,profile_id) do nothing;

      insert into public.teacher_notifications(profile_id,request_id,request_subject_id,title,message)
      values(p_teacher_id,v_row.request_id,v_row.id,
        'Ombi la matokeo limekupangiwa',
        'Sasa umepangiwa kuingiza matokeo ya '||v_row.subject_name||' — '||v_row.form||'.');

      v_assigned := v_assigned+1;
    end if;
  end loop;
  return v_assigned;
end;
$$;

create or replace function public.on_teacher_profile_or_credential_change_assign_waiting()
returns trigger
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare v_profile_id uuid;
begin
  if tg_table_name='profiles' then
    v_profile_id := new.id;
  else
    v_profile_id := new.profile_id;
  end if;
  if v_profile_id is not null then
    perform public.assign_waiting_result_requests_to_teacher(v_profile_id);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_profiles_assign_waiting_result_requests on public.profiles;
create trigger trg_profiles_assign_waiting_result_requests
after insert or update of subject,forms on public.profiles
for each row execute function public.on_teacher_profile_or_credential_change_assign_waiting();

drop trigger if exists trg_teacher_credentials_assign_waiting_result_requests on public.teacher_credentials;
create trigger trg_teacher_credentials_assign_waiting_result_requests
after insert or update of is_active on public.teacher_credentials
for each row when (new.is_active=true)
execute function public.on_teacher_profile_or_credential_change_assign_waiting();

create or replace function public.create_result_request_atomic(p_payload jsonb)
returns uuid
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $function$
declare
  v_form_id uuid;
  v_form_name text;
  v_year text;
  v_title text;
  v_max_marks numeric;
  v_request_id uuid;
  v_item jsonb;
  v_subject_id uuid;
  v_teacher_id uuid;
  v_subject_name text;
  v_teacher_subject text;
  v_teacher_forms text[];
  v_roster_count integer;
  v_request_subject_id uuid;
  v_grade jsonb;
begin
  v_form_id := nullif(p_payload->>'formId','')::uuid;
  v_year := trim(coalesce(p_payload->>'year',''));
  v_title := trim(coalesce(p_payload->>'title',''));
  v_max_marks := coalesce(nullif(p_payload->>'maxMarks','')::numeric,100);

  if v_form_id is null or v_year !~ '^\d{4}$' or v_title = '' then
    raise exception 'Kidato, mwaka au jina la ombi si sahihi.';
  end if;
  if v_max_marks <= 0 or v_max_marks > 10000 then
    raise exception 'Alama za juu lazima ziwe kati ya 1 na 10000.';
  end if;
  if jsonb_typeof(p_payload->'assignments') <> 'array'
     or jsonb_array_length(p_payload->'assignments') = 0 then
    raise exception 'Chagua angalau somo moja.';
  end if;

  select name into v_form_name from public.forms where id=v_form_id;
  if v_form_name is null then raise exception 'Kidato hakijapatikana.'; end if;

  if jsonb_typeof(p_payload->'gradingScale') <> 'array'
     or jsonb_array_length(p_payload->'gradingScale')=0 then
    raise exception 'Viwango vya madaraja havijakamilika.';
  end if;
  for v_grade in select value from jsonb_array_elements(p_payload->'gradingScale')
  loop
    if coalesce((v_grade->>'min')::numeric,-1)<0
       or coalesce((v_grade->>'max')::numeric,-1)>100
       or (v_grade->>'min') is null or (v_grade->>'max') is null
       or (v_grade->>'min')::numeric>(v_grade->>'max')::numeric then
      raise exception 'Viwango vya madaraja si sahihi.';
    end if;
  end loop;

  insert into public.result_requests
    (title,exam_type,form,year,exam_date,max_marks,grading_scale,workflow_status,instructions,due_at,status,created_by)
  values
    (v_title,coalesce(nullif(trim(p_payload->>'examType'),''),'Terminal'),v_form_name,v_year,
     nullif(p_payload->>'examDate','')::date,v_max_marks,p_payload->'gradingScale','open',
     coalesce(nullif(trim(p_payload->>'instructions'),''),'Ingiza alama kwa wanafunzi waliopo kwenye orodha.'),
     nullif(p_payload->>'dueAt','')::timestamptz,'open','secretary')
  returning id into v_request_id;

  for v_item in select value from jsonb_array_elements(p_payload->'assignments')
  loop
    v_subject_id := nullif(v_item->>'subjectId','')::uuid;
    v_teacher_id := nullif(v_item->>'teacherId','')::uuid;
    if v_subject_id is null then raise exception 'Somo lililochaguliwa si sahihi.'; end if;
    select name into v_subject_name from public.subjects where id=v_subject_id;
    if v_subject_name is null then raise exception 'Somo halijapatikana.'; end if;

    if v_teacher_id is not null then
      select subject,forms into v_teacher_subject,v_teacher_forms
      from public.profiles where id=v_teacher_id;
      if not found then raise exception 'Akaunti ya mwalimu haijapatikana.'; end if;
      if not exists(select 1 from public.teacher_credentials where profile_id=v_teacher_id and is_active=true) then
        raise exception 'Mwalimu hana akaunti hai.';
      end if;
      if not exists(select 1 from unnest(coalesce(v_teacher_forms,'{}'::text[])) f where lower(trim(f))=lower(trim(v_form_name))) then
        raise exception 'Mwalimu huyu hajapangiwa kidato hiki.';
      end if;
      if not exists(
        select 1 from regexp_split_to_table(coalesce(v_teacher_subject,''),'[,;|]') s
        where (case when lower(trim(s))='english' then 'english language' else regexp_replace(lower(trim(s)),'\s+',' ','g') end)
          = (case when lower(trim(v_subject_name))='english' then 'english language' else regexp_replace(lower(trim(v_subject_name)),'\s+',' ','g') end)
      ) then raise exception 'Mwalimu huyu hajapangiwa somo hili.'; end if;
    else
      -- If Secretary did not select a teacher, automatically use an eligible active teacher if one exists.
      select p.id into v_teacher_id
      from public.profiles p
      join public.teacher_credentials tc on tc.profile_id=p.id and tc.is_active=true
      where exists(select 1 from unnest(coalesce(p.forms,'{}'::text[])) f where lower(trim(f))=lower(trim(v_form_name)))
        and exists(
          select 1 from regexp_split_to_table(coalesce(p.subject,''),'[,;|]') s
          where (case when lower(trim(s))='english' then 'english language' else regexp_replace(lower(trim(s)),'\s+',' ','g') end)
            = (case when lower(trim(v_subject_name))='english' then 'english language' else regexp_replace(lower(trim(v_subject_name)),'\s+',' ','g') end)
        )
      order by p.full_name limit 1;
    end if;

    if exists(select 1 from public.result_request_subjects where request_id=v_request_id and subject_id=v_subject_id) then
      raise exception 'Somo hili limechaguliwa zaidi ya mara moja.';
    end if;

    insert into public.result_request_subjects(request_id,subject_id,subject_name,assigned_profile_id)
    values(v_request_id,v_subject_id,
      case when lower(trim(v_subject_name))='english' then 'English Language' else v_subject_name end,
      v_teacher_id)
    returning id into v_request_subject_id;

    select count(*) into v_roster_count
    from public.students st
    join public.student_subjects ss on ss.student_id=st.id and ss.subject_id=v_subject_id
      and ss.academic_year=v_year and coalesce(ss.approval_status,'pending') in ('approved','pending')
    where st.form_id=v_form_id and st.academic_year=v_year and st.is_active=true;
    if v_roster_count=0 then raise exception 'Hakuna wanafunzi waliosajiliwa kwenye somo: % (%).',v_subject_name,v_form_name; end if;

    insert into public.result_request_students(request_subject_id,student_id,student_number,student_name)
    select v_request_subject_id,st.id,st.student_number,st.full_name
    from public.students st
    join public.student_subjects ss on ss.student_id=st.id and ss.subject_id=v_subject_id
      and ss.academic_year=v_year and coalesce(ss.approval_status,'pending') in ('approved','pending')
    where st.form_id=v_form_id and st.academic_year=v_year and st.is_active=true;

    if v_teacher_id is not null then
      insert into public.teacher_result_progress(request_subject_id,profile_id,students_total,students_entered,status)
      values(v_request_subject_id,v_teacher_id,v_roster_count,0,'in_progress');
      insert into public.teacher_notifications(profile_id,request_id,request_subject_id,title,message)
      values(v_teacher_id,v_request_id,v_request_subject_id,'Ombi jipya la matokeo',
        'Unaombwa kuingiza matokeo ya '||case when lower(trim(v_subject_name))='english' then 'English Language' else v_subject_name end||' — '||v_form_name||'.');
    end if;
  end loop;

  return v_request_id;
end;
$function$;

revoke all on function public.assign_waiting_result_requests_to_teacher(uuid) from public,anon,authenticated;
revoke all on function public.on_teacher_profile_or_credential_change_assign_waiting() from public,anon,authenticated;
