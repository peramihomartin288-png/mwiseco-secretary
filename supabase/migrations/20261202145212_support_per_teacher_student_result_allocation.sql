
alter table public.result_request_students
  add column if not exists assigned_profile_id uuid references public.profiles(id) on delete set null;

create index if not exists result_request_students_assigned_profile_idx
  on public.result_request_students(assigned_profile_id, request_subject_id);

update public.result_request_students rrs
set assigned_profile_id = rqs.assigned_profile_id
from public.result_request_subjects rqs
where rqs.id = rrs.request_subject_id
  and rrs.assigned_profile_id is null
  and rqs.assigned_profile_id is not null;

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
          'Sasa umepangiwa kuingiza matokeo ya '||v_row.subject_name||' — '||v_row.form||'.');
        v_assigned := v_assigned+1;
      end if;
    end if;
  end loop;
  return v_assigned;
end;
$function$;

create or replace function public.create_result_request_atomic(p_payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_form_id uuid;
  v_form_name text;
  v_year text;
  v_title text;
  v_max_marks numeric;
  v_request_id uuid;
  v_item jsonb;
  v_teacher_item jsonb;
  v_subject_id uuid;
  v_teacher_id uuid;
  v_subject_name text;
  v_teacher_subject text;
  v_teacher_forms text[];
  v_roster_count integer;
  v_request_subject_id uuid;
  v_grade jsonb;
  v_student_ids uuid[];
  v_assigned_total integer;
  v_teacher_count integer;
  v_first_teacher uuid;
  v_auto_teacher uuid;
  v_assigned_count integer;
begin
  v_form_id := nullif(p_payload->>'formId','')::uuid;
  v_year := trim(coalesce(p_payload->>'year',''));
  v_title := trim(coalesce(p_payload->>'title',''));
  v_max_marks := coalesce(nullif(p_payload->>'maxMarks','')::numeric,100);

  if v_form_id is null or v_year !~ '^\d{4}$' or v_title = '' then
    raise exception 'Kidato, mwaka au jina la ombi si sahihi.';
  end if;
  if v_max_marks <= 0 or v_max_marks > 10000 then raise exception 'Alama za juu si sahihi.'; end if;
  if jsonb_typeof(p_payload->'assignments') <> 'array' or jsonb_array_length(p_payload->'assignments') = 0 then
    raise exception 'Hakuna masomo yaliyochaguliwa.';
  end if;
  select name into v_form_name from public.forms where id=v_form_id;
  if v_form_name is null then raise exception 'Kidato hakijapatikana.'; end if;
  if jsonb_typeof(p_payload->'gradingScale') <> 'array' or jsonb_array_length(p_payload->'gradingScale')=0 then
    raise exception 'Viwango vya madaraja havijakamilika.';
  end if;
  for v_grade in select value from jsonb_array_elements(p_payload->'gradingScale') loop
    if coalesce((v_grade->>'min')::numeric,-1)<0 or coalesce((v_grade->>'max')::numeric,-1)>100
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

  for v_item in select value from jsonb_array_elements(p_payload->'assignments') loop
    v_subject_id := nullif(v_item->>'subjectId','')::uuid;
    if v_subject_id is null then raise exception 'Somo lililochaguliwa si sahihi.'; end if;
    select name into v_subject_name from public.subjects where id=v_subject_id;
    if v_subject_name is null then raise exception 'Somo halijapatikana.'; end if;
    if exists(select 1 from public.result_request_subjects where request_id=v_request_id and subject_id=v_subject_id) then
      raise exception 'Somo limechaguliwa zaidi ya mara moja.';
    end if;

    select count(*) into v_roster_count
    from public.students st
    join public.student_subjects ss on ss.student_id=st.id and ss.subject_id=v_subject_id
      and ss.academic_year=v_year and coalesce(ss.approval_status,'pending') in ('approved','pending')
    where st.form_id=v_form_id and st.academic_year=v_year and st.is_active=true;
    if v_roster_count=0 then raise exception 'Hakuna wanafunzi waliosajiliwa kwenye somo: % (%).',v_subject_name,v_form_name; end if;

    v_teacher_count := 0;
    v_first_teacher := null;
    v_assigned_total := 0;
    v_auto_teacher := null;

    if jsonb_typeof(v_item->'teacherAssignments')='array' and jsonb_array_length(v_item->'teacherAssignments') > 0 then
      for v_teacher_item in select value from jsonb_array_elements(v_item->'teacherAssignments') loop
        v_teacher_id := nullif(v_teacher_item->>'teacherId','')::uuid;
        if v_teacher_id is null then raise exception 'Mwalimu hajachaguliwa vizuri.'; end if;
        select subject,forms into v_teacher_subject,v_teacher_forms from public.profiles where id=v_teacher_id;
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

        select array_agg(st.id order by st.student_number) into v_student_ids
        from public.students st
        join public.student_subjects ss on ss.student_id=st.id and ss.subject_id=v_subject_id
          and ss.academic_year=v_year and coalesce(ss.approval_status,'pending') in ('approved','pending')
        where st.form_id=v_form_id and st.academic_year=v_year and st.is_active=true
          and st.id in (select value::uuid from jsonb_array_elements_text(coalesce(v_teacher_item->'studentIds','[]'::jsonb)));
        if coalesce(array_length(v_student_ids,1),0)=0 then raise exception 'Mwalimu mmoja hana wanafunzi aliopangiwa.'; end if;
        if v_assigned_total + array_length(v_student_ids,1) > v_roster_count then raise exception 'Mgawanyo wa wanafunzi una marudio au si sahihi.'; end if;
        if v_first_teacher is null then v_first_teacher:=v_teacher_id; end if;
        v_teacher_count:=v_teacher_count+1;
        v_assigned_total:=v_assigned_total+array_length(v_student_ids,1);
      end loop;
      if v_assigned_total <> v_roster_count then raise exception 'Mgawanyo haujakamilika. Wanafunzi wote wa somo lazima wagawiwe au waachwe wote bila mwalimu.'; end if;
    else
      -- No manual allocation: keep subject waiting, or assign all students to one eligible teacher automatically.
      select p.id into v_auto_teacher
      from public.profiles p join public.teacher_credentials tc on tc.profile_id=p.id and tc.is_active=true
      where exists(select 1 from unnest(coalesce(p.forms,'{}'::text[])) f where lower(trim(f))=lower(trim(v_form_name)))
        and exists(select 1 from regexp_split_to_table(coalesce(p.subject,''),'[,;|]') s
          where (case when lower(trim(s))='english' then 'english language' else regexp_replace(lower(trim(s)),'\s+',' ','g') end)
          = (case when lower(trim(v_subject_name))='english' then 'english language' else regexp_replace(lower(trim(v_subject_name)),'\s+',' ','g') end))
      order by p.full_name limit 1;
      if v_auto_teacher is not null then
        v_teacher_count:=1;
        v_first_teacher:=v_auto_teacher;
        v_assigned_total:=v_roster_count;
      end if;
    end if;

    insert into public.result_request_subjects(request_id,subject_id,subject_name,assigned_profile_id)
    values(v_request_id,v_subject_id,case when lower(trim(v_subject_name))='english' then 'English Language' else v_subject_name end,
      case when v_teacher_count=1 then v_first_teacher else null end)
    returning id into v_request_subject_id;

    insert into public.result_request_students(request_subject_id,student_id,student_number,student_name,assigned_profile_id)
    select v_request_subject_id,st.id,st.student_number,st.full_name,
      case when v_teacher_count=0 then null
           when v_auto_teacher is not null then v_auto_teacher
           else (select (ta.value->>'teacherId')::uuid
                 from jsonb_array_elements(v_item->'teacherAssignments') ta
                 where st.id in (select value::uuid from jsonb_array_elements_text(coalesce(ta.value->'studentIds','[]'::jsonb)))
                 limit 1)
      end
    from public.students st
    join public.student_subjects ss on ss.student_id=st.id and ss.subject_id=v_subject_id
      and ss.academic_year=v_year and coalesce(ss.approval_status,'pending') in ('approved','pending')
    where st.form_id=v_form_id and st.academic_year=v_year and st.is_active=true
    order by st.student_number;

    for v_teacher_item in
      select jsonb_build_object('teacherId',v_auto_teacher,'studentCount',v_roster_count)
      where v_auto_teacher is not null
      union all
      select jsonb_build_object('teacherId',ta.value->>'teacherId','studentCount',(
        select count(*) from public.result_request_students r
        where r.request_subject_id=v_request_subject_id and r.assigned_profile_id=(ta.value->>'teacherId')::uuid
      ))
      from jsonb_array_elements(coalesce(v_item->'teacherAssignments','[]'::jsonb)) ta
      where v_auto_teacher is null
    loop
      v_teacher_id := (v_teacher_item->>'teacherId')::uuid;
      v_assigned_count := (v_teacher_item->>'studentCount')::integer;
      if v_assigned_count > 0 then
        insert into public.teacher_result_progress(request_subject_id,profile_id,students_total,students_entered,status)
        values(v_request_subject_id,v_teacher_id,v_assigned_count,0,'in_progress');
        insert into public.teacher_notifications(profile_id,request_id,request_subject_id,title,message)
        values(v_teacher_id,v_request_id,v_request_subject_id,'Ombi jipya la matokeo',
          'Unaombwa kuingiza matokeo ya '||case when lower(trim(v_subject_name))='english' then 'English Language' else v_subject_name end||
          ' — '||v_form_name||'. Umepewa wanafunzi '||v_assigned_count||' kati ya '||v_roster_count||'.');
      end if;
    end loop;
  end loop;
  return v_request_id;
end;
$function$;

revoke all on function public.create_result_request_atomic(jsonb) from public, anon, authenticated;
grant execute on function public.create_result_request_atomic(jsonb) to service_role;
