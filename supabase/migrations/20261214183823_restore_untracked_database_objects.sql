-- Reconcile database objects previously installed outside migration history.
-- Definitions were read from the live production catalog and reviewed for current grants.
create table if not exists public.teacher_mark_audit (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null,
  request_subject_id uuid not null,
  profile_id uuid not null,
  student_id uuid,
  student_number text not null,
  previous_marks numeric,
  new_marks numeric not null,
  action text not null check (action in ('insert','update')),
  changed_at timestamptz not null default now()
);
create index if not exists teacher_mark_audit_request_idx on public.teacher_mark_audit (request_subject_id, changed_at desc);
create index if not exists teacher_mark_audit_profile_idx on public.teacher_mark_audit (profile_id, changed_at desc);
alter table public.teacher_mark_audit enable row level security;
revoke all on public.teacher_mark_audit from public, anon, authenticated;
grant all on public.teacher_mark_audit to service_role;

CREATE OR REPLACE FUNCTION public.audit_teacher_mark_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
begin
  insert into public.teacher_mark_audit
    (entry_id, request_subject_id, profile_id, student_id, student_number, previous_marks, new_marks, action)
  values
    (new.id, new.request_subject_id, new.profile_id, new.student_id, new.student_number,
     case when tg_op = 'UPDATE' then old.marks else null end,
     new.marks,
     case when tg_op = 'UPDATE' then 'update' else 'insert' end);
  return new;
end;
$function$;

drop trigger if exists teacher_mark_audit_trigger on public.teacher_result_entries;
create trigger teacher_mark_audit_trigger after insert or update of marks on public.teacher_result_entries
for each row execute function public.audit_teacher_mark_change();
revoke all on function public.audit_teacher_mark_change() from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.secretary_import_school_results(p_token text, p_exam_type text, p_form text, p_year text, p_rows jsonb, p_replace_existing boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_token_hash text;
  v_inserted integer := 0;
  v_exam_type text := coalesce(nullif(btrim(p_exam_type), ''), 'UNKNOWN');
  v_form text := coalesce(nullif(btrim(p_form), ''), 'UNKNOWN');
  v_year text := coalesce(nullif(btrim(p_year), ''), to_char(current_date, 'YYYY'));
begin
  if p_token is null or p_token !~ '^[a-fA-F0-9]{64}$' then
    raise exception 'Kikao cha Katibu si sahihi. Ingia tena.' using errcode = '28000';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'Orodha ya wanafunzi haijatambuliwa.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_rows) < 1 or jsonb_array_length(p_rows) > 1000 then
    raise exception 'Idadi ya wanafunzi lazima iwe kati ya 1 na 1000.' using errcode = '22023';
  end if;

  v_token_hash := encode(extensions.digest(p_token, 'sha256'), 'hex');
  if not exists (
    select 1 from public.mwiseco_admin_sessions s
    where s.token_hash = v_token_hash
      and s.email = 'mwishowashambasec07@gmail.com'
      and s.expires_at > now()
  ) then
    raise exception 'Kikao cha Katibu kimeisha. Ingia tena.' using errcode = '28000';
  end if;

  if coalesce(p_replace_existing, false) then
    delete from public.results_school
    where exam_type = v_exam_type and form = v_form and year = v_year;
  end if;

  insert into public.results_school (
    student_number, student_name, exam_type, form, year, sex, points, division, subjects
  )
  select
    nullif(btrim(r->>'student_number'), ''),
    nullif(btrim(r->>'student_name'), ''),
    v_exam_type,
    v_form,
    v_year,
    coalesce(nullif(btrim(r->>'sex'), ''), 'U'),
    nullif(btrim(r->>'points'), ''),
    nullif(btrim(r->>'division'), ''),
    case when jsonb_typeof(r->'subjects') = 'object' then r->'subjects' else '{}'::jsonb end
  from jsonb_array_elements(p_rows) as item(r);

  get diagnostics v_inserted = row_count;
  return jsonb_build_object('inserted', v_inserted, 'exam_type', v_exam_type, 'form', v_form, 'year', v_year);
end;
$function$;

revoke all on function public.secretary_import_school_results(text,text,text,text,jsonb,boolean) from public, anon, authenticated;
grant execute on function public.secretary_import_school_results(text,text,text,text,jsonb,boolean) to service_role;

CREATE OR REPLACE FUNCTION public.secretary_import_school_results_v2(p_token text, p_exam_type text, p_form text, p_year text, p_school_number text, p_rows jsonb, p_replace_existing boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_token_hash text;
  v_inserted integer := 0;
  v_exam_type text := nullif(btrim(p_exam_type), '');
  v_form text := nullif(btrim(p_form), '');
  v_year text := nullif(btrim(p_year), '');
  v_school_number text := upper(nullif(btrim(p_school_number), ''));
  v_duplicate text;
  v_bad_number text;
begin
  if p_token is null or p_token !~ '^[a-fA-F0-9]{64}$' then
    raise exception 'Kikao cha Katibu si sahihi. Ingia tena.' using errcode = '28000';
  end if;
  if v_exam_type is null or v_form is null or v_year is null
     or length(v_year) <> 4 or v_year !~ '^[0-9]{4}$'
     or v_school_number is null then
    raise exception 'Aina ya mtihani, kidato, mwaka na namba ya shule vinahitajika.' using errcode = '22023';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array'
     or jsonb_array_length(p_rows) < 1 or jsonb_array_length(p_rows) > 1000 then
    raise exception 'Orodha ya wanafunzi lazima iwe na rekodi 1 hadi 1000.' using errcode = '22023';
  end if;

  v_token_hash := encode(extensions.digest(p_token, 'sha256'), 'hex');
  if not exists (
    select 1 from public.mwiseco_admin_sessions s
    where s.token_hash = v_token_hash
      and s.email = 'mwishowashambasec07@gmail.com'
      and s.expires_at > now()
  ) then
    raise exception 'Kikao cha Katibu kimeisha. Ingia tena.' using errcode = '28000';
  end if;

  select btrim(r->>'student_number') into v_duplicate
  from jsonb_array_elements(p_rows) as item(r)
  where nullif(btrim(r->>'student_number'), '') is not null
  group by btrim(r->>'student_number')
  having count(*) > 1
  limit 1;
  if v_duplicate is not null then
    raise exception 'Namba ya mwanafunzi imejirudia kwenye Excel: %', v_duplicate using errcode = '23505';
  end if;

  select btrim(r->>'student_number') into v_bad_number
  from jsonb_array_elements(p_rows) as item(r)
  where nullif(btrim(r->>'student_number'), '') is not null
    and upper(btrim(r->>'student_number')) not like v_school_number || '/%'
  limit 1;
  if v_bad_number is not null then
    raise exception 'Namba % haiendani na kituo %.', v_bad_number, v_school_number using errcode = '22023';
  end if;

  if coalesce(p_replace_existing, false) then
    delete from public.results_school
    where exam_type = v_exam_type
      and form = v_form
      and year = v_year
      and upper(student_number) like v_school_number || '/%';
  end if;

  insert into public.results_school (
    student_number, student_name, exam_type, form, year, sex, points, division, subjects
  )
  select
    nullif(btrim(r->>'student_number'), ''),
    nullif(btrim(r->>'student_name'), ''),
    v_exam_type,
    v_form,
    v_year,
    coalesce(nullif(btrim(r->>'sex'), ''), 'U'),
    nullif(btrim(r->>'points'), ''),
    nullif(btrim(r->>'division'), ''),
    case when jsonb_typeof(r->'subjects') = 'object' then r->'subjects' else '{}'::jsonb end
  from jsonb_array_elements(p_rows) as item(r);

  get diagnostics v_inserted = row_count;
  return jsonb_build_object(
    'inserted', v_inserted,
    'exam_type', v_exam_type,
    'form', v_form,
    'year', v_year,
    'school_number', v_school_number
  );
end;
$function$;

revoke all on function public.secretary_import_school_results_v2(text,text,text,text,text,jsonb,boolean) from public, anon, authenticated;
grant execute on function public.secretary_import_school_results_v2(text,text,text,text,text,jsonb,boolean) to service_role;

alter table public.teacher_form_subjects drop constraint if exists teacher_form_subjects_academic_year_check;
alter table public.teacher_form_subjects add constraint teacher_form_subjects_academic_year_check check (academic_year ~ '^[0-9]{4}$');
