create or replace function public.create_result_request_atomic(p_payload jsonb)
returns uuid
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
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
    raise exception 'Chagua angalau somo moja na mwalimu mmoja.';
  end if;

  select name into v_form_name from public.forms where id = v_form_id;
  if v_form_name is null then raise exception 'Kidato hakijapatikana.'; end if;

  if jsonb_typeof(p_payload->'gradingScale') <> 'array'
     or jsonb_array_length(p_payload->'gradingScale') = 0 then
    raise exception 'Viwango vya madaraja havijakamilika.';
  end if;
  for v_grade in select value from jsonb_array_elements(p_payload->'gradingScale')
  loop
    if coalesce((v_grade->>'min')::numeric,-1) < 0
       or coalesce((v_grade->>'max')::numeric,-1) > 100
       or (v_grade->>'min') is null or (v_grade->>'max') is null
       or (v_grade->>'min')::numeric > (v_grade->>'max')::numeric then
      raise exception 'Viwango vya madaraja si sahihi.';
    end if;
  end loop;

  insert into public.result_requests
    (title,exam_type,form,year,exam_date,max_marks,grading_scale,workflow_status,
     instructions,due_at,status,created_by)
  values
    (v_title,
     coalesce(nullif(trim(p_payload->>'examType'),''),'Terminal'),
     v_form_name,v_year,
     nullif(p_payload->>'examDate','')::date,
     v_max_marks,
     p_payload->'gradingScale',
     'open',
     coalesce(nullif(trim(p_payload->>'instructions'),''),'Ingiza alama kwa wanafunzi waliopo kwenye orodha.'),
     nullif(p_payload->>'dueAt','')::timestamptz,
     'open','secretary')
  returning id into v_request_id;

  for v_item in select value from jsonb_array_elements(p_payload->'assignments')
  loop
    v_subject_id := nullif(v_item->>'subjectId','')::uuid;
    v_teacher_id := nullif(v_item->>'teacherId','')::uuid;
    if v_subject_id is null or v_teacher_id is null then
      raise exception 'Somo au mwalimu aliyechaguliwa si sahihi.';
    end if;

    select name into v_subject_name from public.subjects where id = v_subject_id;
    if v_subject_name is null then raise exception 'Somo halijapatikana.'; end if;

    select subject, forms into v_teacher_subject, v_teacher_forms
    from public.profiles where id = v_teacher_id;
    if not found then raise exception 'Akaunti ya mwalimu haijapatikana.'; end if;
    if not exists (
      select 1 from public.teacher_credentials
      where profile_id = v_teacher_id and is_active = true
    ) then raise exception 'Mwalimu hana akaunti hai.'; end if;
    if not exists (
      select 1 from unnest(coalesce(v_teacher_forms,'{}'::text[])) f
      where lower(trim(f)) = lower(trim(v_form_name))
    ) then raise exception 'Mwalimu huyu hajapangiwa kidato hiki.'; end if;
    if not exists (
      select 1
      from regexp_split_to_table(coalesce(v_teacher_subject,''),'[,;|]') s
      where
        (case when lower(trim(s)) = 'english' then 'english language' else regexp_replace(lower(trim(s)),'\s+',' ','g') end)
        =
        (case when lower(trim(v_subject_name)) = 'english' then 'english language' else regexp_replace(lower(trim(v_subject_name)),'\s+',' ','g') end)
    ) then raise exception 'Mwalimu huyu hajapangiwa somo hili.'; end if;

    if exists (
      select 1 from public.result_request_subjects
      where request_id = v_request_id and subject_id = v_subject_id
    ) then raise exception 'Somo hili limechaguliwa zaidi ya mara moja.'; end if;

    insert into public.result_request_subjects(request_id,subject_id,subject_name,assigned_profile_id)
    values(v_request_id,v_subject_id,
      case when lower(trim(v_subject_name))='english' then 'English Language' else v_subject_name end,
      v_teacher_id)
    returning id into v_request_subject_id;

    -- Include both pending and approved subject registrations so learners are not silently omitted.
    select count(*) into v_roster_count
    from public.students st
    join public.student_subjects ss
      on ss.student_id=st.id
     and ss.subject_id=v_subject_id
     and ss.academic_year=v_year
     and coalesce(ss.approval_status,'pending') in ('approved','pending')
    where st.form_id=v_form_id
      and st.academic_year=v_year
      and st.is_active=true;

    if v_roster_count = 0 then
      raise exception 'Hakuna wanafunzi waliosajiliwa kwenye somo: % (%).',v_subject_name,v_form_name;
    end if;

    insert into public.result_request_students(request_subject_id,student_id,student_number,student_name)
    select v_request_subject_id, st.id, st.student_number, st.full_name
    from public.students st
    join public.student_subjects ss
      on ss.student_id=st.id
     and ss.subject_id=v_subject_id
     and ss.academic_year=v_year
     and coalesce(ss.approval_status,'pending') in ('approved','pending')
    where st.form_id=v_form_id
      and st.academic_year=v_year
      and st.is_active=true;

    insert into public.teacher_result_progress
      (request_subject_id,profile_id,students_total,students_entered,status)
    values(v_request_subject_id,v_teacher_id,v_roster_count,0,'in_progress');

    insert into public.teacher_notifications(profile_id,request_id,request_subject_id,title,message)
    values(v_teacher_id,v_request_id,v_request_subject_id,
      'Ombi jipya la matokeo',
      'Unaombwa kuingiza matokeo ya '||
      case when lower(trim(v_subject_name))='english' then 'English Language' else v_subject_name end||
      ' — '||v_form_name||'.');
  end loop;

  return v_request_id;
end;
$function$;