-- Stage 2: academic registry integrity and atomic operations.
-- This migration preserves existing student identifiers and all historical rows.

alter table public.students
  add column if not exists normalized_full_name text
  generated always as (lower(regexp_replace(trim(full_name), E'\\s+', ' ', 'g'))) stored;

create unique index if not exists students_active_identity_uidx
  on public.students (form_id, academic_year, sex, normalized_full_name)
  where is_active = true;

-- Student numbers are scoped to a form and academic year. Historical imports
-- legitimately contain the same displayed number in different forms.
create unique index if not exists students_number_form_year_uidx
  on public.students (student_number, form_id, academic_year);

create or replace function public.set_students_updated_at()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists students_set_updated_at on public.students;
create trigger students_set_updated_at
before update on public.students
for each row execute function public.set_students_updated_at();

alter table public.profiles
  add column if not exists is_active boolean not null default true;

-- Public staff-directory reads should no longer expose deactivated teacher profiles.
drop policy if exists "Public read access for profiles" on public.profiles;
create policy "Public read access for active profiles"
  on public.profiles for select to public
  using (is_active = true);

create table if not exists public.student_subject_change_audit (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete restrict,
  subject_id uuid not null references public.subjects(id) on delete restrict,
  academic_year text not null check (academic_year ~ '^[0-9]{4}$'),
  action text not null check (action in ('added','restored','removed')),
  previous_status text,
  new_status text not null check (new_status in ('pending','approved','rejected')),
  actor text not null,
  reason text,
  created_at timestamptz not null default now()
);

create index if not exists student_subject_change_audit_student_idx
  on public.student_subject_change_audit(student_id, academic_year, created_at desc);

alter table public.student_subject_change_audit enable row level security;
revoke all privileges on public.student_subject_change_audit from public, anon, authenticated;
grant all privileges on public.student_subject_change_audit to service_role;

create table if not exists public.teacher_profile_deactivation_audit (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete restrict,
  actor_email text not null,
  reason text,
  created_at timestamptz not null default now()
);

alter table public.teacher_profile_deactivation_audit enable row level security;
revoke all privileges on public.teacher_profile_deactivation_audit from public, anon, authenticated;
grant all privileges on public.teacher_profile_deactivation_audit to service_role;

-- Backfill normalized teacher/form/subject assignments from the verified legacy
-- profile fields. The comma-separated subjects are split into individual subjects.
-- Only active teacher PIN accounts are copied, and only for the live academic year.
insert into public.teacher_form_subjects
  (profile_id, form_id, subject_id, academic_year, is_active)
select distinct
  p.id,
  f.id,
  s.id,
  '2027',
  true
from public.profiles p
join public.teacher_credentials tc
  on tc.profile_id = p.id and tc.is_active = true
cross join lateral unnest(coalesce(p.forms, '{}'::text[])) as form_name(value)
cross join lateral unnest(string_to_array(coalesce(p.subject, ''), ',')) as subject_name(value)
join public.forms f
  on lower(trim(f.name)) = lower(trim(form_name.value))
join public.subjects s
  on lower(trim(s.name)) = lower(trim(subject_name.value))
where lower(trim(coalesce(p.role, ''))) in
  ('mwalimu','teacher','head academic teacher','mkuu wa shule')
  and p.is_active = true
on conflict (profile_id, form_id, subject_id, academic_year)
do update set is_active = true;

create or replace function public.import_students_batch(
  p_form_id uuid,
  p_academic_year text,
  p_rows jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_row jsonb;
  v_name text;
  v_sex text;
  v_key text;
  v_seen text[] := '{}'::text[];
  v_subject_ids uuid[];
  v_subject_id uuid;
  v_student_id uuid;
  v_batch_id uuid;
  v_imported integer := 0;
  v_skipped integer := 0;
  v_subject_links integer := 0;
  v_count integer := 0;
  v_linked integer := 0;
begin
  if p_form_id is null or not exists (select 1 from public.forms where id = p_form_id) then
    raise exception 'Kidato kilichochaguliwa hakipo.';
  end if;
  if p_academic_year is null or p_academic_year !~ '^[0-9]{4}
    raise exception 'Mwaka wa masomo si sahihi.';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'Orodha ya wanafunzi haijasomeka.';
  end if;
  v_count := jsonb_array_length(p_rows);
  if v_count < 1 or v_count > 5000 then
    raise exception 'Import lazima iwe na kati ya mwanafunzi 1 na 5000.';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_form_id::text || ':' || p_academic_year));

  insert into public.student_import_batches
    (file_name, academic_year, created_by, total_rows, status)
  values
    ('Secretary student import', p_academic_year, 'secretary', v_count, 'processing')
  returning id into v_batch_id;

  for v_row in select value from jsonb_array_elements(p_rows)
  loop
    if jsonb_typeof(v_row) <> 'object' then
      raise exception 'Kuna safu ya Excel isiyo sahihi.';
    end if;

    v_name := regexp_replace(trim(coalesce(v_row->>'full_name','')), E'\\s+', ' ', 'g');
    v_sex := upper(trim(coalesce(v_row->>'sex','')));

    if char_length(v_name) < 2 or char_length(v_name) > 180 then
      raise exception 'Jina la mwanafunzi lazima liwe na herufi 2 hadi 180.';
    end if;
    if v_sex not in ('F','M') then
      raise exception 'Jinsia ya mwanafunzi lazima iwe F au M.';
    end if;

    v_key := v_sex || '|' || lower(v_name);
    if v_key = any(v_seen) then
      v_skipped := v_skipped + 1;
      continue;
    end if;
    v_seen := array_append(v_seen, v_key);

    select s.id into v_student_id
    from public.students s
    where s.form_id = p_form_id
      and s.academic_year = p_academic_year
      and s.sex = v_sex
      and s.is_active = true
      and s.normalized_full_name = lower(v_name)
    limit 1;

    if v_student_id is not null then
      v_skipped := v_skipped + 1;
      v_student_id := null;
      continue;
    end if;

    v_subject_ids := '{}'::uuid[];
    if v_row ? 'subject_ids' and jsonb_typeof(v_row->'subject_ids') <> 'array' then
      raise exception 'Orodha ya masomo ya mwanafunzi si sahihi.';
    end if;
    if jsonb_typeof(v_row->'subject_ids') = 'array' then
      select coalesce(array_agg(distinct value::uuid), '{}'::uuid[])
        into v_subject_ids
      from jsonb_array_elements_text(v_row->'subject_ids');
    end if;
    if cardinality(v_subject_ids) > 17 then
      raise exception 'Mwanafunzi hawezi kuingizwa na zaidi ya masomo 17.';
    end if;
    if exists (
      select 1
      from unnest(v_subject_ids) requested(id)
      left join public.subjects s on s.id = requested.id
      where s.id is null
    ) then
      raise exception 'Kuna somo lisilopatikana kwenye jedwali la masomo.';
    end if;

    insert into public.students
      (full_name, sex, form_id, academic_year, import_batch_id)
    values
      (v_name, v_sex, p_form_id, p_academic_year, v_batch_id)
    returning id into v_student_id;

    foreach v_subject_id in array v_subject_ids
    loop
      insert into public.student_subjects
        (student_id, subject_id, academic_year, import_batch_id)
      values
        (v_student_id, v_subject_id, p_academic_year, v_batch_id)
      on conflict (student_id, subject_id, academic_year) do nothing;
      get diagnostics v_linked = row_count;
      v_subject_links := v_subject_links + v_linked;
    end loop;

    v_imported := v_imported + 1;
  end loop;

  update public.student_import_batches
  set imported_rows = v_imported,
      skipped_rows = v_skipped,
      status = 'completed'
  where id = v_batch_id;

  return jsonb_build_object(
    'batch_id', v_batch_id,
    'total_rows', v_count,
    'imported_rows', v_imported,
    'skipped_rows', v_skipped,
    'subject_links_created', v_subject_links
  );
end;
$$;

revoke all on function public.import_students_batch(uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.import_students_batch(uuid,text,jsonb) to service_role;

create or replace function public.import_student_subjects_batch(
  p_form_id uuid,
  p_academic_year text,
  p_rows jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_row jsonb;
  v_student_id uuid;
  v_subject_id uuid;
  v_ids uuid[];
  v_batch_id uuid;
  v_total integer;
  v_created integer := 0;
  v_skipped integer := 0;
  v_changed integer;
  v_created_row boolean;
begin
  if p_form_id is null or not exists (select 1 from public.forms where id = p_form_id) then
    raise exception 'Kidato kilichochaguliwa hakipo.';
  end if;
  if p_academic_year is null or p_academic_year !~ '^[0-9]{4}
    raise exception 'Mwaka wa masomo si sahihi.';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'Orodha ya masomo haijasomeka.';
  end if;
  v_total := jsonb_array_length(p_rows);
  if v_total < 1 or v_total > 5000 then
    raise exception 'Import lazima iwe na kati ya mwanafunzi 1 na 5000.';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_form_id::text || ':' || p_academic_year));

  insert into public.student_import_batches
    (file_name, academic_year, created_by, total_rows, status)
  values
    ('Secretary subject import', p_academic_year, 'secretary', v_total, 'processing')
  returning id into v_batch_id;

  for v_row in select value from jsonb_array_elements(p_rows)
  loop
    if jsonb_typeof(v_row) <> 'object' then
      raise exception 'Kuna safu isiyo sahihi kwenye Excel.';
    end if;
    v_student_id := null;
    select s.id into v_student_id
    from public.students s
    where s.id = (v_row->>'student_id')::uuid
      and s.form_id = p_form_id
      and s.academic_year = p_academic_year
      and s.is_active = true;
    if v_student_id is null then
      raise exception 'Mwanafunzi kwenye Excel hakulingana na kidato au mwaka uliochaguliwa.';
    end if;

    if jsonb_typeof(v_row->'subject_ids') <> 'array' then
      raise exception 'Orodha ya masomo ya mwanafunzi si sahihi.';
    end if;
    select coalesce(array_agg(distinct value::uuid), '{}'::uuid[])
      into v_ids
    from jsonb_array_elements_text(v_row->'subject_ids');
    if cardinality(v_ids) < 1 or cardinality(v_ids) > 17 then
      raise exception 'Chagua angalau somo moja na si zaidi ya masomo 17.';
    end if;
    if exists (
      select 1 from unnest(v_ids) requested(id)
      left join public.subjects s on s.id = requested.id
      where s.id is null
    ) then
      raise exception 'Kuna somo lisilopatikana kwenye jedwali la masomo.';
    end if;

    foreach v_subject_id in array v_ids
    loop
      insert into public.student_subjects
        (student_id, subject_id, academic_year, approval_status, import_batch_id)
      values
        (v_student_id, v_subject_id, p_academic_year, 'pending', v_batch_id)
      on conflict (student_id, subject_id, academic_year)
      do update set
        approval_status = case
          when public.student_subjects.approval_status = 'rejected' then 'pending'
          else public.student_subjects.approval_status
        end,
        approved_at = case
          when public.student_subjects.approval_status = 'rejected' then null
          else public.student_subjects.approved_at
        end,
        approved_by = case
          when public.student_subjects.approval_status = 'rejected' then null
          else public.student_subjects.approved_by
        end,
        approval_note = case
          when public.student_subjects.approval_status = 'rejected' then null
          else public.student_subjects.approval_note
        end
      returning (xmax = 0) into v_created_row;

      if v_created_row then
        v_created := v_created + 1;
      else
        v_skipped := v_skipped + 1;
      end if;
    end loop;
  end loop;

  update public.student_import_batches
  set imported_rows = v_created,
      skipped_rows = v_skipped,
      status = 'completed'
  where id = v_batch_id;

  return jsonb_build_object(
    'batch_id', v_batch_id,
    'total_rows', v_total,
    'imported_rows', v_created,
    'skipped_rows', v_skipped
  );
end;
$$;

revoke all on function public.import_student_subjects_batch(uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.import_student_subjects_batch(uuid,text,jsonb) to service_role;

create or replace function public.save_student_record(
  p_student_id uuid,
  p_full_name text,
  p_sex text,
  p_subject_ids uuid[],
  p_actor text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_student public.students%rowtype;
  v_name text;
  v_sex text;
  v_required_ids uuid[];
  v_final_ids uuid[];
  v_subject_id uuid;
  v_year text;
  v_added integer := 0;
  v_removed integer := 0;
begin
  select * into v_student
  from public.students
  where id = p_student_id and is_active = true
  for update;
  if not found then
    raise exception 'Mwanafunzi hayupo kwenye orodha hai.';
  end if;

  v_name := regexp_replace(trim(coalesce(p_full_name,'')), E'\\s+', ' ', 'g');
  v_sex := upper(trim(coalesce(p_sex,'')));
  if char_length(v_name) < 2 or char_length(v_name) > 180 then
    raise exception 'Jina la mwanafunzi lazima liwe na herufi 2 hadi 180.';
  end if;
  if v_sex not in ('F','M') then
    raise exception 'Jinsia ya mwanafunzi lazima iwe F au M.';
  end if;

  if coalesce(cardinality(p_subject_ids),0) > 17 then
    raise exception 'Mwanafunzi hawezi kuwa na zaidi ya masomo 17.';
  end if;
  if exists (
    select 1 from unnest(coalesce(p_subject_ids,'{}'::uuid[])) requested(id)
    left join public.subjects s on s.id = requested.id
    where s.id is null
  ) then
    raise exception 'Kuna somo lisilopatikana kwenye jedwali la masomo.';
  end if;

  v_required_ids := '{}'::uuid[];
  if v_student.cohort_start_year is not null and v_student.cohort_start_year >= 2025 then
    select coalesce(array_agg(id), '{}'::uuid[])
      into v_required_ids
    from public.subjects
    where name in (
      'Mathematics','Kiswahili','English',
      'Business Study','Geography','Historia ya Tanzania na Maadili'
    );
    if cardinality(v_required_ids) <> 6 then
      raise exception 'Masomo sita ya lazima ya mtaala mpya hayajakamilika.';
    end if;
  end if;

  select coalesce(array_agg(distinct id), '{}'::uuid[])
    into v_final_ids
  from (
    select unnest(coalesce(p_subject_ids,'{}'::uuid[])) as id
    union all
    select unnest(v_required_ids) as id
  ) requested;

  v_year := v_student.academic_year;

  insert into public.student_subject_change_audit
    (student_id, subject_id, academic_year, action, previous_status, new_status, actor, reason)
  select ss.student_id, ss.subject_id, ss.academic_year, 'removed',
         ss.approval_status, 'rejected', coalesce(nullif(trim(p_actor),''),'secretary'),
         'Removed from the active student subject selection'
  from public.student_subjects ss
  where ss.student_id = p_student_id
    and ss.academic_year = v_year
    and not (ss.subject_id = any(v_final_ids))
    and ss.approval_status <> 'rejected';

  update public.student_subjects ss
  set approval_status = 'rejected',
      approved_at = now(),
      approved_by = coalesce(nullif(trim(p_actor),''),'secretary'),
      approval_note = 'Removed from the active student subject selection'
  where ss.student_id = p_student_id
    and ss.academic_year = v_year
    and not (ss.subject_id = any(v_final_ids))
    and ss.approval_status <> 'rejected';
  get diagnostics v_removed = row_count;

  insert into public.student_subject_change_audit
    (student_id, subject_id, academic_year, action, previous_status, new_status, actor, reason)
  select p_student_id, requested.id, v_year,
         case when old.id is null then 'added' else 'restored' end,
         old.approval_status, 'pending',
         coalesce(nullif(trim(p_actor),''),'secretary'),
         'Selected in the student subject editor'
  from unnest(v_final_ids) requested(id)
  left join public.student_subjects old
    on old.student_id = p_student_id
   and old.subject_id = requested.id
   and old.academic_year = v_year
  where old.id is null or old.approval_status = 'rejected';

  foreach v_subject_id in array v_final_ids
  loop
    insert into public.student_subjects
      (student_id, subject_id, academic_year, approval_status)
    values (p_student_id, v_subject_id, v_year, 'pending')
    on conflict (student_id, subject_id, academic_year)
    do update set
      approval_status = 'pending',
      approved_at = null,
      approved_by = null,
      approval_note = null
    where public.student_subjects.approval_status = 'rejected';
    get diagnostics v_added = row_count;
  end loop;

  update public.students
  set full_name = v_name,
      sex = v_sex
  where id = p_student_id;

  return jsonb_build_object(
    'student_id', p_student_id,
    'subject_ids_saved', cardinality(v_final_ids),
    'removed_subject_links', v_removed
  );
end;
$$;

revoke all on function public.save_student_record(uuid,text,text,uuid[],text) from public, anon, authenticated;
grant execute on function public.save_student_record(uuid,text,text,uuid[],text) to service_role;

create or replace function public.save_teacher_academic_assignments(
  p_teacher_id uuid,
  p_academic_year text,
  p_form_ids uuid[],
  p_subject_ids uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_role text;
  v_forms text[];
  v_subjects text[];
  v_assignment_count integer := 0;
begin
  if p_academic_year !~ '^[0-9]{4}$' then
    raise exception 'Mwaka wa masomo si sahihi.';
  end if;
  if coalesce(cardinality(p_form_ids),0) < 1 or cardinality(p_form_ids) > 4
     or coalesce(cardinality(p_subject_ids),0) < 1 or cardinality(p_subject_ids) > 17 then
    raise exception 'Chagua kidato kimoja hadi vinne na somo moja hadi kumi na saba.';
  end if;
  if cardinality(p_form_ids) <> (select count(distinct value) from unnest(p_form_ids) as requested(value))
     or cardinality(p_subject_ids) <> (select count(distinct value) from unnest(p_subject_ids) as requested(value)) then
    raise exception 'Kuna kidato au somo lililochaguliwa zaidi ya mara moja.';
  end if;

  select role into v_role
  from public.profiles
  where id = p_teacher_id and is_active = true
  for update;
  if not found then
    raise exception 'Mwalimu hayupo au akaunti yake imezimwa.';
  end if;
  if lower(trim(coalesce(v_role,''))) not in
     ('mwalimu','teacher','head academic teacher','mkuu wa shule') then
    raise exception 'Profile iliyochaguliwa si ya mwalimu.';
  end if;
  if not exists (
    select 1 from public.teacher_credentials
    where profile_id = p_teacher_id and is_active = true
  ) then
    raise exception 'Mwalimu hana akaunti ya PIN iliyo hai.';
  end if;
  if (select count(*) from public.forms where id = any(p_form_ids)) <> cardinality(p_form_ids) then
    raise exception 'Kuna kidato kisichopatikana.';
  end if;
  if (select count(*) from public.subjects where id = any(p_subject_ids)) <> cardinality(p_subject_ids) then
    raise exception 'Kuna somo lisilopatikana.';
  end if;

  select array_agg(name order by name) into v_forms
  from public.forms where id = any(p_form_ids);
  select array_agg(name order by name) into v_subjects
  from public.subjects where id = any(p_subject_ids);

  update public.teacher_form_subjects
  set is_active = false
  where profile_id = p_teacher_id and academic_year = p_academic_year and is_active = true;

  insert into public.teacher_form_subjects
    (profile_id, form_id, subject_id, academic_year, is_active)
  select p_teacher_id, form_id, subject_id, p_academic_year, true
  from unnest(p_form_ids) form_id
  cross join unnest(p_subject_ids) subject_id
  on conflict (profile_id, form_id, subject_id, academic_year)
  do update set is_active = true;
  get diagnostics v_assignment_count = row_count;

  update public.profiles
  set forms = v_forms,
      subject = array_to_string(v_subjects, ', ')
  where id = p_teacher_id;

  return jsonb_build_object(
    'teacher_id', p_teacher_id,
    'academic_year', p_academic_year,
    'forms_saved', cardinality(v_forms),
    'subjects_saved', cardinality(v_subjects),
    'assignments_saved', v_assignment_count
  );
end;
$$;

revoke all on function public.save_teacher_academic_assignments(uuid,text,uuid[],uuid[]) from public, anon, authenticated;
grant execute on function public.save_teacher_academic_assignments(uuid,text,uuid[],uuid[]) to service_role;

create or replace function public.deactivate_teacher_profile(
  p_teacher_id uuid,
  p_actor_email text,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_role text;
  v_rows integer := 0;
begin
  select role into v_role
  from public.profiles
  where id = p_teacher_id and is_active = true
  for update;
  if not found then
    raise exception 'Mwalimu hayupo au akaunti yake tayari imezimwa.';
  end if;
  if lower(trim(coalesce(v_role,''))) not in
     ('mwalimu','teacher','head academic teacher','mkuu wa shule') then
    raise exception 'Profile iliyochaguliwa si ya mwalimu.';
  end if;

  update public.profiles set is_active = false where id = p_teacher_id;
  update public.teacher_credentials set is_active = false where profile_id = p_teacher_id;
  delete from public.teacher_sessions where profile_id = p_teacher_id;
  update public.teacher_form_subjects
  set is_active = false
  where profile_id = p_teacher_id and is_active = true;
  insert into public.teacher_profile_deactivation_audit
    (profile_id, actor_email, reason)
  values
    (p_teacher_id, coalesce(nullif(trim(p_actor_email),''),'secretary'),
     nullif(left(trim(coalesce(p_reason,'')),500),''));

  get diagnostics v_rows = row_count;
  return jsonb_build_object('teacher_id',p_teacher_id,'active',false);
end;
$$;

revoke all on function public.deactivate_teacher_profile(uuid,text,text) from public, anon, authenticated;
grant execute on function public.deactivate_teacher_profile(uuid,text,text) to service_role;
 or p_academic_year::integer < 2000 then
    raise exception 'Mwaka wa masomo si sahihi.';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'Orodha ya wanafunzi haijasomeka.';
  end if;
  v_count := jsonb_array_length(p_rows);
  if v_count < 1 or v_count > 5000 then
    raise exception 'Import lazima iwe na kati ya mwanafunzi 1 na 5000.';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_form_id::text || ':' || p_academic_year));

  insert into public.student_import_batches
    (file_name, academic_year, created_by, total_rows, status)
  values
    ('Secretary student import', p_academic_year, 'secretary', v_count, 'processing')
  returning id into v_batch_id;

  for v_row in select value from jsonb_array_elements(p_rows)
  loop
    if jsonb_typeof(v_row) <> 'object' then
      raise exception 'Kuna safu ya Excel isiyo sahihi.';
    end if;

    v_name := regexp_replace(trim(coalesce(v_row->>'full_name','')), E'\\s+', ' ', 'g');
    v_sex := upper(trim(coalesce(v_row->>'sex','')));

    if char_length(v_name) < 2 or char_length(v_name) > 180 then
      raise exception 'Jina la mwanafunzi lazima liwe na herufi 2 hadi 180.';
    end if;
    if v_sex not in ('F','M') then
      raise exception 'Jinsia ya mwanafunzi lazima iwe F au M.';
    end if;

    v_key := v_sex || '|' || lower(v_name);
    if v_key = any(v_seen) then
      v_skipped := v_skipped + 1;
      continue;
    end if;
    v_seen := array_append(v_seen, v_key);

    select s.id into v_student_id
    from public.students s
    where s.form_id = p_form_id
      and s.academic_year = p_academic_year
      and s.sex = v_sex
      and s.is_active = true
      and s.normalized_full_name = lower(v_name)
    limit 1;

    if v_student_id is not null then
      v_skipped := v_skipped + 1;
      v_student_id := null;
      continue;
    end if;

    v_subject_ids := '{}'::uuid[];
    if v_row ? 'subject_ids' and jsonb_typeof(v_row->'subject_ids') <> 'array' then
      raise exception 'Orodha ya masomo ya mwanafunzi si sahihi.';
    end if;
    if jsonb_typeof(v_row->'subject_ids') = 'array' then
      select coalesce(array_agg(distinct value::uuid), '{}'::uuid[])
        into v_subject_ids
      from jsonb_array_elements_text(v_row->'subject_ids');
    end if;
    if cardinality(v_subject_ids) > 17 then
      raise exception 'Mwanafunzi hawezi kuingizwa na zaidi ya masomo 17.';
    end if;
    if exists (
      select 1
      from unnest(v_subject_ids) requested(id)
      left join public.subjects s on s.id = requested.id
      where s.id is null
    ) then
      raise exception 'Kuna somo lisilopatikana kwenye jedwali la masomo.';
    end if;

    insert into public.students
      (full_name, sex, form_id, academic_year, import_batch_id)
    values
      (v_name, v_sex, p_form_id, p_academic_year, v_batch_id)
    returning id into v_student_id;

    foreach v_subject_id in array v_subject_ids
    loop
      insert into public.student_subjects
        (student_id, subject_id, academic_year, import_batch_id)
      values
        (v_student_id, v_subject_id, p_academic_year, v_batch_id)
      on conflict (student_id, subject_id, academic_year) do nothing;
      get diagnostics v_linked = row_count;
      v_subject_links := v_subject_links + v_linked;
    end loop;

    v_imported := v_imported + 1;
  end loop;

  update public.student_import_batches
  set imported_rows = v_imported,
      skipped_rows = v_skipped,
      status = 'completed'
  where id = v_batch_id;

  return jsonb_build_object(
    'batch_id', v_batch_id,
    'total_rows', v_count,
    'imported_rows', v_imported,
    'skipped_rows', v_skipped,
    'subject_links_created', v_subject_links
  );
end;
$$;

revoke all on function public.import_students_batch(uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.import_students_batch(uuid,text,jsonb) to service_role;

create or replace function public.import_student_subjects_batch(
  p_form_id uuid,
  p_academic_year text,
  p_rows jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_row jsonb;
  v_student_id uuid;
  v_subject_id uuid;
  v_ids uuid[];
  v_batch_id uuid;
  v_total integer;
  v_created integer := 0;
  v_skipped integer := 0;
  v_changed integer;
  v_created_row integer;
begin
  if p_form_id is null or not exists (select 1 from public.forms where id = p_form_id) then
    raise exception 'Kidato kilichochaguliwa hakipo.';
  end if;
  if p_academic_year !~ '^[0-9]{4}$' then
    raise exception 'Mwaka wa masomo si sahihi.';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'Orodha ya masomo haijasomeka.';
  end if;
  v_total := jsonb_array_length(p_rows);
  if v_total < 1 or v_total > 5000 then
    raise exception 'Import lazima iwe na kati ya mwanafunzi 1 na 5000.';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_form_id::text || ':' || p_academic_year));

  insert into public.student_import_batches
    (file_name, academic_year, created_by, total_rows, status)
  values
    ('Secretary subject import', p_academic_year, 'secretary', v_total, 'processing')
  returning id into v_batch_id;

  for v_row in select value from jsonb_array_elements(p_rows)
  loop
    if jsonb_typeof(v_row) <> 'object' then
      raise exception 'Kuna safu isiyo sahihi kwenye Excel.';
    end if;
    v_student_id := null;
    select s.id into v_student_id
    from public.students s
    where s.id = (v_row->>'student_id')::uuid
      and s.form_id = p_form_id
      and s.academic_year = p_academic_year
      and s.is_active = true;
    if v_student_id is null then
      raise exception 'Mwanafunzi kwenye Excel hakulingana na kidato au mwaka uliochaguliwa.';
    end if;

    if jsonb_typeof(v_row->'subject_ids') <> 'array' then
      raise exception 'Orodha ya masomo ya mwanafunzi si sahihi.';
    end if;
    select coalesce(array_agg(distinct value::uuid), '{}'::uuid[])
      into v_ids
    from jsonb_array_elements_text(v_row->'subject_ids');
    if cardinality(v_ids) < 1 or cardinality(v_ids) > 17 then
      raise exception 'Chagua angalau somo moja na si zaidi ya masomo 17.';
    end if;
    if exists (
      select 1 from unnest(v_ids) requested(id)
      left join public.subjects s on s.id = requested.id
      where s.id is null
    ) then
      raise exception 'Kuna somo lisilopatikana kwenye jedwali la masomo.';
    end if;

    foreach v_subject_id in array v_ids
    loop
      insert into public.student_subjects
        (student_id, subject_id, academic_year, approval_status, import_batch_id)
      values
        (v_student_id, v_subject_id, p_academic_year, 'pending', v_batch_id)
      on conflict (student_id, subject_id, academic_year)
      do update set
        approval_status = case
          when public.student_subjects.approval_status = 'rejected' then 'pending'
          else public.student_subjects.approval_status
        end,
        approved_at = case
          when public.student_subjects.approval_status = 'rejected' then null
          else public.student_subjects.approved_at
        end,
        approved_by = case
          when public.student_subjects.approval_status = 'rejected' then null
          else public.student_subjects.approved_by
        end,
        approval_note = case
          when public.student_subjects.approval_status = 'rejected' then null
          else public.student_subjects.approval_note
        end
      returning (xmax = 0) into v_created_row;

      if v_created_row = 1 then
        v_created := v_created + 1;
      else
        v_skipped := v_skipped + 1;
      end if;
    end loop;
  end loop;

  update public.student_import_batches
  set imported_rows = v_created,
      skipped_rows = v_skipped,
      status = 'completed'
  where id = v_batch_id;

  return jsonb_build_object(
    'batch_id', v_batch_id,
    'total_rows', v_total,
    'imported_rows', v_created,
    'skipped_rows', v_skipped
  );
end;
$$;

revoke all on function public.import_student_subjects_batch(uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.import_student_subjects_batch(uuid,text,jsonb) to service_role;

create or replace function public.save_student_record(
  p_student_id uuid,
  p_full_name text,
  p_sex text,
  p_subject_ids uuid[],
  p_actor text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_student public.students%rowtype;
  v_name text;
  v_sex text;
  v_required_ids uuid[];
  v_final_ids uuid[];
  v_subject_id uuid;
  v_year text;
  v_added integer := 0;
  v_removed integer := 0;
begin
  select * into v_student
  from public.students
  where id = p_student_id and is_active = true
  for update;
  if not found then
    raise exception 'Mwanafunzi hayupo kwenye orodha hai.';
  end if;

  v_name := regexp_replace(trim(coalesce(p_full_name,'')), E'\\s+', ' ', 'g');
  v_sex := upper(trim(coalesce(p_sex,'')));
  if char_length(v_name) < 2 or char_length(v_name) > 180 then
    raise exception 'Jina la mwanafunzi lazima liwe na herufi 2 hadi 180.';
  end if;
  if v_sex not in ('F','M') then
    raise exception 'Jinsia ya mwanafunzi lazima iwe F au M.';
  end if;

  if coalesce(cardinality(p_subject_ids),0) > 17 then
    raise exception 'Mwanafunzi hawezi kuwa na zaidi ya masomo 17.';
  end if;
  if exists (
    select 1 from unnest(coalesce(p_subject_ids,'{}'::uuid[])) requested(id)
    left join public.subjects s on s.id = requested.id
    where s.id is null
  ) then
    raise exception 'Kuna somo lisilopatikana kwenye jedwali la masomo.';
  end if;

  v_required_ids := '{}'::uuid[];
  if v_student.cohort_start_year is not null and v_student.cohort_start_year >= 2025 then
    select coalesce(array_agg(id), '{}'::uuid[])
      into v_required_ids
    from public.subjects
    where name in (
      'Mathematics','Kiswahili','English',
      'Business Study','Geography','Historia ya Tanzania na Maadili'
    );
    if cardinality(v_required_ids) <> 6 then
      raise exception 'Masomo sita ya lazima ya mtaala mpya hayajakamilika.';
    end if;
  end if;

  select coalesce(array_agg(distinct id), '{}'::uuid[])
    into v_final_ids
  from (
    select unnest(coalesce(p_subject_ids,'{}'::uuid[])) as id
    union all
    select unnest(v_required_ids) as id
  ) requested;

  v_year := v_student.academic_year;

  insert into public.student_subject_change_audit
    (student_id, subject_id, academic_year, action, previous_status, new_status, actor, reason)
  select ss.student_id, ss.subject_id, ss.academic_year, 'removed',
         ss.approval_status, 'rejected', coalesce(nullif(trim(p_actor),''),'secretary'),
         'Removed from the active student subject selection'
  from public.student_subjects ss
  where ss.student_id = p_student_id
    and ss.academic_year = v_year
    and not (ss.subject_id = any(v_final_ids))
    and ss.approval_status <> 'rejected';

  update public.student_subjects ss
  set approval_status = 'rejected',
      approved_at = now(),
      approved_by = coalesce(nullif(trim(p_actor),''),'secretary'),
      approval_note = 'Removed from the active student subject selection'
  where ss.student_id = p_student_id
    and ss.academic_year = v_year
    and not (ss.subject_id = any(v_final_ids))
    and ss.approval_status <> 'rejected';
  get diagnostics v_removed = row_count;

  insert into public.student_subject_change_audit
    (student_id, subject_id, academic_year, action, previous_status, new_status, actor, reason)
  select p_student_id, requested.id, v_year,
         case when old.id is null then 'added' else 'restored' end,
         old.approval_status, 'pending',
         coalesce(nullif(trim(p_actor),''),'secretary'),
         'Selected in the student subject editor'
  from unnest(v_final_ids) requested(id)
  left join public.student_subjects old
    on old.student_id = p_student_id
   and old.subject_id = requested.id
   and old.academic_year = v_year
  where old.id is null or old.approval_status = 'rejected';

  foreach v_subject_id in array v_final_ids
  loop
    insert into public.student_subjects
      (student_id, subject_id, academic_year, approval_status)
    values (p_student_id, v_subject_id, v_year, 'pending')
    on conflict (student_id, subject_id, academic_year)
    do update set
      approval_status = 'pending',
      approved_at = null,
      approved_by = null,
      approval_note = null
    where public.student_subjects.approval_status = 'rejected';
    get diagnostics v_added = row_count;
  end loop;

  update public.students
  set full_name = v_name,
      sex = v_sex
  where id = p_student_id;

  return jsonb_build_object(
    'student_id', p_student_id,
    'subject_ids_saved', cardinality(v_final_ids),
    'removed_subject_links', v_removed
  );
end;
$$;

revoke all on function public.save_student_record(uuid,text,text,uuid[],text) from public, anon, authenticated;
grant execute on function public.save_student_record(uuid,text,text,uuid[],text) to service_role;

create or replace function public.save_teacher_academic_assignments(
  p_teacher_id uuid,
  p_academic_year text,
  p_form_ids uuid[],
  p_subject_ids uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_role text;
  v_forms text[];
  v_subjects text[];
  v_assignment_count integer := 0;
begin
  if p_academic_year !~ '^[0-9]{4}$' then
    raise exception 'Mwaka wa masomo si sahihi.';
  end if;
  if coalesce(cardinality(p_form_ids),0) < 1 or cardinality(p_form_ids) > 4
     or coalesce(cardinality(p_subject_ids),0) < 1 or cardinality(p_subject_ids) > 17 then
    raise exception 'Chagua kidato kimoja hadi vinne na somo moja hadi kumi na saba.';
  end if;
  if cardinality(p_form_ids) <> (select count(distinct x) from unnest(p_form_ids) x)
     or cardinality(p_subject_ids) <> (select count(distinct x) from unnest(p_subject_ids) x) then
    raise exception 'Kuna kidato au somo lililochaguliwa zaidi ya mara moja.';
  end if;

  select role into v_role
  from public.profiles
  where id = p_teacher_id and is_active = true
  for update;
  if not found then
    raise exception 'Mwalimu hayupo au akaunti yake imezimwa.';
  end if;
  if lower(trim(coalesce(v_role,''))) not in
     ('mwalimu','teacher','head academic teacher','mkuu wa shule') then
    raise exception 'Profile iliyochaguliwa si ya mwalimu.';
  end if;
  if not exists (
    select 1 from public.teacher_credentials
    where profile_id = p_teacher_id and is_active = true
  ) then
    raise exception 'Mwalimu hana akaunti ya PIN iliyo hai.';
  end if;
  if (select count(*) from public.forms where id = any(p_form_ids)) <> cardinality(p_form_ids) then
    raise exception 'Kuna kidato kisichopatikana.';
  end if;
  if (select count(*) from public.subjects where id = any(p_subject_ids)) <> cardinality(p_subject_ids) then
    raise exception 'Kuna somo lisilopatikana.';
  end if;

  select array_agg(name order by name) into v_forms
  from public.forms where id = any(p_form_ids);
  select array_agg(name order by name) into v_subjects
  from public.subjects where id = any(p_subject_ids);

  update public.teacher_form_subjects
  set is_active = false
  where profile_id = p_teacher_id and academic_year = p_academic_year and is_active = true;

  insert into public.teacher_form_subjects
    (profile_id, form_id, subject_id, academic_year, is_active)
  select p_teacher_id, form_id, subject_id, p_academic_year, true
  from unnest(p_form_ids) form_id
  cross join unnest(p_subject_ids) subject_id
  on conflict (profile_id, form_id, subject_id, academic_year)
  do update set is_active = true;
  get diagnostics v_assignment_count = row_count;

  update public.profiles
  set forms = v_forms,
      subject = array_to_string(v_subjects, ', ')
  where id = p_teacher_id;

  return jsonb_build_object(
    'teacher_id', p_teacher_id,
    'academic_year', p_academic_year,
    'forms_saved', cardinality(v_forms),
    'subjects_saved', cardinality(v_subjects),
    'assignments_saved', v_assignment_count
  );
end;
$$;

revoke all on function public.save_teacher_academic_assignments(uuid,text,uuid[],uuid[]) from public, anon, authenticated;
grant execute on function public.save_teacher_academic_assignments(uuid,text,uuid[],uuid[]) to service_role;

create or replace function public.deactivate_teacher_profile(
  p_teacher_id uuid,
  p_actor_email text,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_role text;
  v_rows integer := 0;
begin
  select role into v_role
  from public.profiles
  where id = p_teacher_id and is_active = true
  for update;
  if not found then
    raise exception 'Mwalimu hayupo au akaunti yake tayari imezimwa.';
  end if;
  if lower(trim(coalesce(v_role,''))) not in
     ('mwalimu','teacher','head academic teacher','mkuu wa shule') then
    raise exception 'Profile iliyochaguliwa si ya mwalimu.';
  end if;

  update public.profiles set is_active = false where id = p_teacher_id;
  update public.teacher_credentials set is_active = false where profile_id = p_teacher_id;
  delete from public.teacher_sessions where profile_id = p_teacher_id;
  update public.teacher_form_subjects
  set is_active = false
  where profile_id = p_teacher_id and is_active = true;
  insert into public.teacher_profile_deactivation_audit
    (profile_id, actor_email, reason)
  values
    (p_teacher_id, coalesce(nullif(trim(p_actor_email),''),'secretary'),
     nullif(left(trim(coalesce(p_reason,'')),500),''));

  get diagnostics v_rows = row_count;
  return jsonb_build_object('teacher_id',p_teacher_id,'active',false);
end;
$$;

revoke all on function public.deactivate_teacher_profile(uuid,text,text) from public, anon, authenticated;
grant execute on function public.deactivate_teacher_profile(uuid,text,text) to service_role;
 then
    raise exception 'Mwaka wa masomo si sahihi.';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'Orodha ya masomo haijasomeka.';
  end if;
  v_total := jsonb_array_length(p_rows);
  if v_total < 1 or v_total > 5000 then
    raise exception 'Import lazima iwe na kati ya mwanafunzi 1 na 5000.';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_form_id::text || ':' || p_academic_year));

  insert into public.student_import_batches
    (file_name, academic_year, created_by, total_rows, status)
  values
    ('Secretary subject import', p_academic_year, 'secretary', v_total, 'processing')
  returning id into v_batch_id;

  for v_row in select value from jsonb_array_elements(p_rows)
  loop
    if jsonb_typeof(v_row) <> 'object' then
      raise exception 'Kuna safu isiyo sahihi kwenye Excel.';
    end if;
    v_student_id := null;
    select s.id into v_student_id
    from public.students s
    where s.id = (v_row->>'student_id')::uuid
      and s.form_id = p_form_id
      and s.academic_year = p_academic_year
      and s.is_active = true;
    if v_student_id is null then
      raise exception 'Mwanafunzi kwenye Excel hakulingana na kidato au mwaka uliochaguliwa.';
    end if;

    if jsonb_typeof(v_row->'subject_ids') <> 'array' then
      raise exception 'Orodha ya masomo ya mwanafunzi si sahihi.';
    end if;
    select coalesce(array_agg(distinct value::uuid), '{}'::uuid[])
      into v_ids
    from jsonb_array_elements_text(v_row->'subject_ids');
    if cardinality(v_ids) < 1 or cardinality(v_ids) > 17 then
      raise exception 'Chagua angalau somo moja na si zaidi ya masomo 17.';
    end if;
    if exists (
      select 1 from unnest(v_ids) requested(id)
      left join public.subjects s on s.id = requested.id
      where s.id is null
    ) then
      raise exception 'Kuna somo lisilopatikana kwenye jedwali la masomo.';
    end if;

    foreach v_subject_id in array v_ids
    loop
      insert into public.student_subjects
        (student_id, subject_id, academic_year, approval_status, import_batch_id)
      values
        (v_student_id, v_subject_id, p_academic_year, 'pending', v_batch_id)
      on conflict (student_id, subject_id, academic_year)
      do update set
        approval_status = case
          when public.student_subjects.approval_status = 'rejected' then 'pending'
          else public.student_subjects.approval_status
        end,
        approved_at = case
          when public.student_subjects.approval_status = 'rejected' then null
          else public.student_subjects.approved_at
        end,
        approved_by = case
          when public.student_subjects.approval_status = 'rejected' then null
          else public.student_subjects.approved_by
        end,
        approval_note = case
          when public.student_subjects.approval_status = 'rejected' then null
          else public.student_subjects.approval_note
        end
      returning (xmax = 0) into v_created_row;

      if v_created_row = 1 then
        v_created := v_created + 1;
      else
        v_skipped := v_skipped + 1;
      end if;
    end loop;
  end loop;

  update public.student_import_batches
  set imported_rows = v_created,
      skipped_rows = v_skipped,
      status = 'completed'
  where id = v_batch_id;

  return jsonb_build_object(
    'batch_id', v_batch_id,
    'total_rows', v_total,
    'imported_rows', v_created,
    'skipped_rows', v_skipped
  );
end;
$$;

revoke all on function public.import_student_subjects_batch(uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.import_student_subjects_batch(uuid,text,jsonb) to service_role;

create or replace function public.save_student_record(
  p_student_id uuid,
  p_full_name text,
  p_sex text,
  p_subject_ids uuid[],
  p_actor text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_student public.students%rowtype;
  v_name text;
  v_sex text;
  v_required_ids uuid[];
  v_final_ids uuid[];
  v_subject_id uuid;
  v_year text;
  v_added integer := 0;
  v_removed integer := 0;
begin
  select * into v_student
  from public.students
  where id = p_student_id and is_active = true
  for update;
  if not found then
    raise exception 'Mwanafunzi hayupo kwenye orodha hai.';
  end if;

  v_name := regexp_replace(trim(coalesce(p_full_name,'')), E'\\s+', ' ', 'g');
  v_sex := upper(trim(coalesce(p_sex,'')));
  if char_length(v_name) < 2 or char_length(v_name) > 180 then
    raise exception 'Jina la mwanafunzi lazima liwe na herufi 2 hadi 180.';
  end if;
  if v_sex not in ('F','M') then
    raise exception 'Jinsia ya mwanafunzi lazima iwe F au M.';
  end if;

  if coalesce(cardinality(p_subject_ids),0) > 17 then
    raise exception 'Mwanafunzi hawezi kuwa na zaidi ya masomo 17.';
  end if;
  if exists (
    select 1 from unnest(coalesce(p_subject_ids,'{}'::uuid[])) requested(id)
    left join public.subjects s on s.id = requested.id
    where s.id is null
  ) then
    raise exception 'Kuna somo lisilopatikana kwenye jedwali la masomo.';
  end if;

  v_required_ids := '{}'::uuid[];
  if v_student.cohort_start_year is not null and v_student.cohort_start_year >= 2025 then
    select coalesce(array_agg(id), '{}'::uuid[])
      into v_required_ids
    from public.subjects
    where name in (
      'Mathematics','Kiswahili','English',
      'Business Study','Geography','Historia ya Tanzania na Maadili'
    );
    if cardinality(v_required_ids) <> 6 then
      raise exception 'Masomo sita ya lazima ya mtaala mpya hayajakamilika.';
    end if;
  end if;

  select coalesce(array_agg(distinct id), '{}'::uuid[])
    into v_final_ids
  from (
    select unnest(coalesce(p_subject_ids,'{}'::uuid[])) as id
    union all
    select unnest(v_required_ids) as id
  ) requested;

  v_year := v_student.academic_year;

  insert into public.student_subject_change_audit
    (student_id, subject_id, academic_year, action, previous_status, new_status, actor, reason)
  select ss.student_id, ss.subject_id, ss.academic_year, 'removed',
         ss.approval_status, 'rejected', coalesce(nullif(trim(p_actor),''),'secretary'),
         'Removed from the active student subject selection'
  from public.student_subjects ss
  where ss.student_id = p_student_id
    and ss.academic_year = v_year
    and not (ss.subject_id = any(v_final_ids))
    and ss.approval_status <> 'rejected';

  update public.student_subjects ss
  set approval_status = 'rejected',
      approved_at = now(),
      approved_by = coalesce(nullif(trim(p_actor),''),'secretary'),
      approval_note = 'Removed from the active student subject selection'
  where ss.student_id = p_student_id
    and ss.academic_year = v_year
    and not (ss.subject_id = any(v_final_ids))
    and ss.approval_status <> 'rejected';
  get diagnostics v_removed = row_count;

  insert into public.student_subject_change_audit
    (student_id, subject_id, academic_year, action, previous_status, new_status, actor, reason)
  select p_student_id, requested.id, v_year,
         case when old.id is null then 'added' else 'restored' end,
         old.approval_status, 'pending',
         coalesce(nullif(trim(p_actor),''),'secretary'),
         'Selected in the student subject editor'
  from unnest(v_final_ids) requested(id)
  left join public.student_subjects old
    on old.student_id = p_student_id
   and old.subject_id = requested.id
   and old.academic_year = v_year
  where old.id is null or old.approval_status = 'rejected';

  foreach v_subject_id in array v_final_ids
  loop
    insert into public.student_subjects
      (student_id, subject_id, academic_year, approval_status)
    values (p_student_id, v_subject_id, v_year, 'pending')
    on conflict (student_id, subject_id, academic_year)
    do update set
      approval_status = 'pending',
      approved_at = null,
      approved_by = null,
      approval_note = null
    where public.student_subjects.approval_status = 'rejected';
    get diagnostics v_added = row_count;
  end loop;

  update public.students
  set full_name = v_name,
      sex = v_sex
  where id = p_student_id;

  return jsonb_build_object(
    'student_id', p_student_id,
    'subject_ids_saved', cardinality(v_final_ids),
    'removed_subject_links', v_removed
  );
end;
$$;

revoke all on function public.save_student_record(uuid,text,text,uuid[],text) from public, anon, authenticated;
grant execute on function public.save_student_record(uuid,text,text,uuid[],text) to service_role;

create or replace function public.save_teacher_academic_assignments(
  p_teacher_id uuid,
  p_academic_year text,
  p_form_ids uuid[],
  p_subject_ids uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_role text;
  v_forms text[];
  v_subjects text[];
  v_assignment_count integer := 0;
begin
  if p_academic_year !~ '^[0-9]{4}$' then
    raise exception 'Mwaka wa masomo si sahihi.';
  end if;
  if coalesce(cardinality(p_form_ids),0) < 1 or cardinality(p_form_ids) > 4
     or coalesce(cardinality(p_subject_ids),0) < 1 or cardinality(p_subject_ids) > 17 then
    raise exception 'Chagua kidato kimoja hadi vinne na somo moja hadi kumi na saba.';
  end if;
  if cardinality(p_form_ids) <> (select count(distinct x) from unnest(p_form_ids) x)
     or cardinality(p_subject_ids) <> (select count(distinct x) from unnest(p_subject_ids) x) then
    raise exception 'Kuna kidato au somo lililochaguliwa zaidi ya mara moja.';
  end if;

  select role into v_role
  from public.profiles
  where id = p_teacher_id and is_active = true
  for update;
  if not found then
    raise exception 'Mwalimu hayupo au akaunti yake imezimwa.';
  end if;
  if lower(trim(coalesce(v_role,''))) not in
     ('mwalimu','teacher','head academic teacher','mkuu wa shule') then
    raise exception 'Profile iliyochaguliwa si ya mwalimu.';
  end if;
  if not exists (
    select 1 from public.teacher_credentials
    where profile_id = p_teacher_id and is_active = true
  ) then
    raise exception 'Mwalimu hana akaunti ya PIN iliyo hai.';
  end if;
  if (select count(*) from public.forms where id = any(p_form_ids)) <> cardinality(p_form_ids) then
    raise exception 'Kuna kidato kisichopatikana.';
  end if;
  if (select count(*) from public.subjects where id = any(p_subject_ids)) <> cardinality(p_subject_ids) then
    raise exception 'Kuna somo lisilopatikana.';
  end if;

  select array_agg(name order by name) into v_forms
  from public.forms where id = any(p_form_ids);
  select array_agg(name order by name) into v_subjects
  from public.subjects where id = any(p_subject_ids);

  update public.teacher_form_subjects
  set is_active = false
  where profile_id = p_teacher_id and academic_year = p_academic_year and is_active = true;

  insert into public.teacher_form_subjects
    (profile_id, form_id, subject_id, academic_year, is_active)
  select p_teacher_id, form_id, subject_id, p_academic_year, true
  from unnest(p_form_ids) form_id
  cross join unnest(p_subject_ids) subject_id
  on conflict (profile_id, form_id, subject_id, academic_year)
  do update set is_active = true;
  get diagnostics v_assignment_count = row_count;

  update public.profiles
  set forms = v_forms,
      subject = array_to_string(v_subjects, ', ')
  where id = p_teacher_id;

  return jsonb_build_object(
    'teacher_id', p_teacher_id,
    'academic_year', p_academic_year,
    'forms_saved', cardinality(v_forms),
    'subjects_saved', cardinality(v_subjects),
    'assignments_saved', v_assignment_count
  );
end;
$$;

revoke all on function public.save_teacher_academic_assignments(uuid,text,uuid[],uuid[]) from public, anon, authenticated;
grant execute on function public.save_teacher_academic_assignments(uuid,text,uuid[],uuid[]) to service_role;

create or replace function public.deactivate_teacher_profile(
  p_teacher_id uuid,
  p_actor_email text,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_role text;
  v_rows integer := 0;
begin
  select role into v_role
  from public.profiles
  where id = p_teacher_id and is_active = true
  for update;
  if not found then
    raise exception 'Mwalimu hayupo au akaunti yake tayari imezimwa.';
  end if;
  if lower(trim(coalesce(v_role,''))) not in
     ('mwalimu','teacher','head academic teacher','mkuu wa shule') then
    raise exception 'Profile iliyochaguliwa si ya mwalimu.';
  end if;

  update public.profiles set is_active = false where id = p_teacher_id;
  update public.teacher_credentials set is_active = false where profile_id = p_teacher_id;
  delete from public.teacher_sessions where profile_id = p_teacher_id;
  update public.teacher_form_subjects
  set is_active = false
  where profile_id = p_teacher_id and is_active = true;
  insert into public.teacher_profile_deactivation_audit
    (profile_id, actor_email, reason)
  values
    (p_teacher_id, coalesce(nullif(trim(p_actor_email),''),'secretary'),
     nullif(left(trim(coalesce(p_reason,'')),500),''));

  get diagnostics v_rows = row_count;
  return jsonb_build_object('teacher_id',p_teacher_id,'active',false);
end;
$$;

revoke all on function public.deactivate_teacher_profile(uuid,text,text) from public, anon, authenticated;
grant execute on function public.deactivate_teacher_profile(uuid,text,text) to service_role;
 or p_academic_year::integer < 2000 then
    raise exception 'Mwaka wa masomo si sahihi.';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'Orodha ya wanafunzi haijasomeka.';
  end if;
  v_count := jsonb_array_length(p_rows);
  if v_count < 1 or v_count > 5000 then
    raise exception 'Import lazima iwe na kati ya mwanafunzi 1 na 5000.';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_form_id::text || ':' || p_academic_year));

  insert into public.student_import_batches
    (file_name, academic_year, created_by, total_rows, status)
  values
    ('Secretary student import', p_academic_year, 'secretary', v_count, 'processing')
  returning id into v_batch_id;

  for v_row in select value from jsonb_array_elements(p_rows)
  loop
    if jsonb_typeof(v_row) <> 'object' then
      raise exception 'Kuna safu ya Excel isiyo sahihi.';
    end if;

    v_name := regexp_replace(trim(coalesce(v_row->>'full_name','')), E'\\s+', ' ', 'g');
    v_sex := upper(trim(coalesce(v_row->>'sex','')));

    if char_length(v_name) < 2 or char_length(v_name) > 180 then
      raise exception 'Jina la mwanafunzi lazima liwe na herufi 2 hadi 180.';
    end if;
    if v_sex not in ('F','M') then
      raise exception 'Jinsia ya mwanafunzi lazima iwe F au M.';
    end if;

    v_key := v_sex || '|' || lower(v_name);
    if v_key = any(v_seen) then
      v_skipped := v_skipped + 1;
      continue;
    end if;
    v_seen := array_append(v_seen, v_key);

    select s.id into v_student_id
    from public.students s
    where s.form_id = p_form_id
      and s.academic_year = p_academic_year
      and s.sex = v_sex
      and s.is_active = true
      and s.normalized_full_name = lower(v_name)
    limit 1;

    if v_student_id is not null then
      v_skipped := v_skipped + 1;
      v_student_id := null;
      continue;
    end if;

    v_subject_ids := '{}'::uuid[];
    if v_row ? 'subject_ids' and jsonb_typeof(v_row->'subject_ids') <> 'array' then
      raise exception 'Orodha ya masomo ya mwanafunzi si sahihi.';
    end if;
    if jsonb_typeof(v_row->'subject_ids') = 'array' then
      select coalesce(array_agg(distinct value::uuid), '{}'::uuid[])
        into v_subject_ids
      from jsonb_array_elements_text(v_row->'subject_ids');
    end if;
    if cardinality(v_subject_ids) > 17 then
      raise exception 'Mwanafunzi hawezi kuingizwa na zaidi ya masomo 17.';
    end if;
    if exists (
      select 1
      from unnest(v_subject_ids) requested(id)
      left join public.subjects s on s.id = requested.id
      where s.id is null
    ) then
      raise exception 'Kuna somo lisilopatikana kwenye jedwali la masomo.';
    end if;

    insert into public.students
      (full_name, sex, form_id, academic_year, import_batch_id)
    values
      (v_name, v_sex, p_form_id, p_academic_year, v_batch_id)
    returning id into v_student_id;

    foreach v_subject_id in array v_subject_ids
    loop
      insert into public.student_subjects
        (student_id, subject_id, academic_year, import_batch_id)
      values
        (v_student_id, v_subject_id, p_academic_year, v_batch_id)
      on conflict (student_id, subject_id, academic_year) do nothing;
      get diagnostics v_linked = row_count;
      v_subject_links := v_subject_links + v_linked;
    end loop;

    v_imported := v_imported + 1;
  end loop;

  update public.student_import_batches
  set imported_rows = v_imported,
      skipped_rows = v_skipped,
      status = 'completed'
  where id = v_batch_id;

  return jsonb_build_object(
    'batch_id', v_batch_id,
    'total_rows', v_count,
    'imported_rows', v_imported,
    'skipped_rows', v_skipped,
    'subject_links_created', v_subject_links
  );
end;
$$;

revoke all on function public.import_students_batch(uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.import_students_batch(uuid,text,jsonb) to service_role;

create or replace function public.import_student_subjects_batch(
  p_form_id uuid,
  p_academic_year text,
  p_rows jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_row jsonb;
  v_student_id uuid;
  v_subject_id uuid;
  v_ids uuid[];
  v_batch_id uuid;
  v_total integer;
  v_created integer := 0;
  v_skipped integer := 0;
  v_changed integer;
  v_created_row integer;
begin
  if p_form_id is null or not exists (select 1 from public.forms where id = p_form_id) then
    raise exception 'Kidato kilichochaguliwa hakipo.';
  end if;
  if p_academic_year !~ '^[0-9]{4}$' then
    raise exception 'Mwaka wa masomo si sahihi.';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'Orodha ya masomo haijasomeka.';
  end if;
  v_total := jsonb_array_length(p_rows);
  if v_total < 1 or v_total > 5000 then
    raise exception 'Import lazima iwe na kati ya mwanafunzi 1 na 5000.';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_form_id::text || ':' || p_academic_year));

  insert into public.student_import_batches
    (file_name, academic_year, created_by, total_rows, status)
  values
    ('Secretary subject import', p_academic_year, 'secretary', v_total, 'processing')
  returning id into v_batch_id;

  for v_row in select value from jsonb_array_elements(p_rows)
  loop
    if jsonb_typeof(v_row) <> 'object' then
      raise exception 'Kuna safu isiyo sahihi kwenye Excel.';
    end if;
    v_student_id := null;
    select s.id into v_student_id
    from public.students s
    where s.id = (v_row->>'student_id')::uuid
      and s.form_id = p_form_id
      and s.academic_year = p_academic_year
      and s.is_active = true;
    if v_student_id is null then
      raise exception 'Mwanafunzi kwenye Excel hakulingana na kidato au mwaka uliochaguliwa.';
    end if;

    if jsonb_typeof(v_row->'subject_ids') <> 'array' then
      raise exception 'Orodha ya masomo ya mwanafunzi si sahihi.';
    end if;
    select coalesce(array_agg(distinct value::uuid), '{}'::uuid[])
      into v_ids
    from jsonb_array_elements_text(v_row->'subject_ids');
    if cardinality(v_ids) < 1 or cardinality(v_ids) > 17 then
      raise exception 'Chagua angalau somo moja na si zaidi ya masomo 17.';
    end if;
    if exists (
      select 1 from unnest(v_ids) requested(id)
      left join public.subjects s on s.id = requested.id
      where s.id is null
    ) then
      raise exception 'Kuna somo lisilopatikana kwenye jedwali la masomo.';
    end if;

    foreach v_subject_id in array v_ids
    loop
      insert into public.student_subjects
        (student_id, subject_id, academic_year, approval_status, import_batch_id)
      values
        (v_student_id, v_subject_id, p_academic_year, 'pending', v_batch_id)
      on conflict (student_id, subject_id, academic_year)
      do update set
        approval_status = case
          when public.student_subjects.approval_status = 'rejected' then 'pending'
          else public.student_subjects.approval_status
        end,
        approved_at = case
          when public.student_subjects.approval_status = 'rejected' then null
          else public.student_subjects.approved_at
        end,
        approved_by = case
          when public.student_subjects.approval_status = 'rejected' then null
          else public.student_subjects.approved_by
        end,
        approval_note = case
          when public.student_subjects.approval_status = 'rejected' then null
          else public.student_subjects.approval_note
        end
      returning (xmax = 0) into v_created_row;

      if v_created_row = 1 then
        v_created := v_created + 1;
      else
        v_skipped := v_skipped + 1;
      end if;
    end loop;
  end loop;

  update public.student_import_batches
  set imported_rows = v_created,
      skipped_rows = v_skipped,
      status = 'completed'
  where id = v_batch_id;

  return jsonb_build_object(
    'batch_id', v_batch_id,
    'total_rows', v_total,
    'imported_rows', v_created,
    'skipped_rows', v_skipped
  );
end;
$$;

revoke all on function public.import_student_subjects_batch(uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.import_student_subjects_batch(uuid,text,jsonb) to service_role;

create or replace function public.save_student_record(
  p_student_id uuid,
  p_full_name text,
  p_sex text,
  p_subject_ids uuid[],
  p_actor text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_student public.students%rowtype;
  v_name text;
  v_sex text;
  v_required_ids uuid[];
  v_final_ids uuid[];
  v_subject_id uuid;
  v_year text;
  v_added integer := 0;
  v_removed integer := 0;
begin
  select * into v_student
  from public.students
  where id = p_student_id and is_active = true
  for update;
  if not found then
    raise exception 'Mwanafunzi hayupo kwenye orodha hai.';
  end if;

  v_name := regexp_replace(trim(coalesce(p_full_name,'')), E'\\s+', ' ', 'g');
  v_sex := upper(trim(coalesce(p_sex,'')));
  if char_length(v_name) < 2 or char_length(v_name) > 180 then
    raise exception 'Jina la mwanafunzi lazima liwe na herufi 2 hadi 180.';
  end if;
  if v_sex not in ('F','M') then
    raise exception 'Jinsia ya mwanafunzi lazima iwe F au M.';
  end if;

  if coalesce(cardinality(p_subject_ids),0) > 17 then
    raise exception 'Mwanafunzi hawezi kuwa na zaidi ya masomo 17.';
  end if;
  if exists (
    select 1 from unnest(coalesce(p_subject_ids,'{}'::uuid[])) requested(id)
    left join public.subjects s on s.id = requested.id
    where s.id is null
  ) then
    raise exception 'Kuna somo lisilopatikana kwenye jedwali la masomo.';
  end if;

  v_required_ids := '{}'::uuid[];
  if v_student.cohort_start_year is not null and v_student.cohort_start_year >= 2025 then
    select coalesce(array_agg(id), '{}'::uuid[])
      into v_required_ids
    from public.subjects
    where name in (
      'Mathematics','Kiswahili','English',
      'Business Study','Geography','Historia ya Tanzania na Maadili'
    );
    if cardinality(v_required_ids) <> 6 then
      raise exception 'Masomo sita ya lazima ya mtaala mpya hayajakamilika.';
    end if;
  end if;

  select coalesce(array_agg(distinct id), '{}'::uuid[])
    into v_final_ids
  from (
    select unnest(coalesce(p_subject_ids,'{}'::uuid[])) as id
    union all
    select unnest(v_required_ids) as id
  ) requested;

  v_year := v_student.academic_year;

  insert into public.student_subject_change_audit
    (student_id, subject_id, academic_year, action, previous_status, new_status, actor, reason)
  select ss.student_id, ss.subject_id, ss.academic_year, 'removed',
         ss.approval_status, 'rejected', coalesce(nullif(trim(p_actor),''),'secretary'),
         'Removed from the active student subject selection'
  from public.student_subjects ss
  where ss.student_id = p_student_id
    and ss.academic_year = v_year
    and not (ss.subject_id = any(v_final_ids))
    and ss.approval_status <> 'rejected';

  update public.student_subjects ss
  set approval_status = 'rejected',
      approved_at = now(),
      approved_by = coalesce(nullif(trim(p_actor),''),'secretary'),
      approval_note = 'Removed from the active student subject selection'
  where ss.student_id = p_student_id
    and ss.academic_year = v_year
    and not (ss.subject_id = any(v_final_ids))
    and ss.approval_status <> 'rejected';
  get diagnostics v_removed = row_count;

  insert into public.student_subject_change_audit
    (student_id, subject_id, academic_year, action, previous_status, new_status, actor, reason)
  select p_student_id, requested.id, v_year,
         case when old.id is null then 'added' else 'restored' end,
         old.approval_status, 'pending',
         coalesce(nullif(trim(p_actor),''),'secretary'),
         'Selected in the student subject editor'
  from unnest(v_final_ids) requested(id)
  left join public.student_subjects old
    on old.student_id = p_student_id
   and old.subject_id = requested.id
   and old.academic_year = v_year
  where old.id is null or old.approval_status = 'rejected';

  foreach v_subject_id in array v_final_ids
  loop
    insert into public.student_subjects
      (student_id, subject_id, academic_year, approval_status)
    values (p_student_id, v_subject_id, v_year, 'pending')
    on conflict (student_id, subject_id, academic_year)
    do update set
      approval_status = 'pending',
      approved_at = null,
      approved_by = null,
      approval_note = null
    where public.student_subjects.approval_status = 'rejected';
    get diagnostics v_added = row_count;
  end loop;

  update public.students
  set full_name = v_name,
      sex = v_sex
  where id = p_student_id;

  return jsonb_build_object(
    'student_id', p_student_id,
    'subject_ids_saved', cardinality(v_final_ids),
    'removed_subject_links', v_removed
  );
end;
$$;

revoke all on function public.save_student_record(uuid,text,text,uuid[],text) from public, anon, authenticated;
grant execute on function public.save_student_record(uuid,text,text,uuid[],text) to service_role;

create or replace function public.save_teacher_academic_assignments(
  p_teacher_id uuid,
  p_academic_year text,
  p_form_ids uuid[],
  p_subject_ids uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_role text;
  v_forms text[];
  v_subjects text[];
  v_assignment_count integer := 0;
begin
  if p_academic_year !~ '^[0-9]{4}$' then
    raise exception 'Mwaka wa masomo si sahihi.';
  end if;
  if coalesce(cardinality(p_form_ids),0) < 1 or cardinality(p_form_ids) > 4
     or coalesce(cardinality(p_subject_ids),0) < 1 or cardinality(p_subject_ids) > 17 then
    raise exception 'Chagua kidato kimoja hadi vinne na somo moja hadi kumi na saba.';
  end if;
  if cardinality(p_form_ids) <> (select count(distinct x) from unnest(p_form_ids) x)
     or cardinality(p_subject_ids) <> (select count(distinct x) from unnest(p_subject_ids) x) then
    raise exception 'Kuna kidato au somo lililochaguliwa zaidi ya mara moja.';
  end if;

  select role into v_role
  from public.profiles
  where id = p_teacher_id and is_active = true
  for update;
  if not found then
    raise exception 'Mwalimu hayupo au akaunti yake imezimwa.';
  end if;
  if lower(trim(coalesce(v_role,''))) not in
     ('mwalimu','teacher','head academic teacher','mkuu wa shule') then
    raise exception 'Profile iliyochaguliwa si ya mwalimu.';
  end if;
  if not exists (
    select 1 from public.teacher_credentials
    where profile_id = p_teacher_id and is_active = true
  ) then
    raise exception 'Mwalimu hana akaunti ya PIN iliyo hai.';
  end if;
  if (select count(*) from public.forms where id = any(p_form_ids)) <> cardinality(p_form_ids) then
    raise exception 'Kuna kidato kisichopatikana.';
  end if;
  if (select count(*) from public.subjects where id = any(p_subject_ids)) <> cardinality(p_subject_ids) then
    raise exception 'Kuna somo lisilopatikana.';
  end if;

  select array_agg(name order by name) into v_forms
  from public.forms where id = any(p_form_ids);
  select array_agg(name order by name) into v_subjects
  from public.subjects where id = any(p_subject_ids);

  update public.teacher_form_subjects
  set is_active = false
  where profile_id = p_teacher_id and academic_year = p_academic_year and is_active = true;

  insert into public.teacher_form_subjects
    (profile_id, form_id, subject_id, academic_year, is_active)
  select p_teacher_id, form_id, subject_id, p_academic_year, true
  from unnest(p_form_ids) form_id
  cross join unnest(p_subject_ids) subject_id
  on conflict (profile_id, form_id, subject_id, academic_year)
  do update set is_active = true;
  get diagnostics v_assignment_count = row_count;

  update public.profiles
  set forms = v_forms,
      subject = array_to_string(v_subjects, ', ')
  where id = p_teacher_id;

  return jsonb_build_object(
    'teacher_id', p_teacher_id,
    'academic_year', p_academic_year,
    'forms_saved', cardinality(v_forms),
    'subjects_saved', cardinality(v_subjects),
    'assignments_saved', v_assignment_count
  );
end;
$$;

revoke all on function public.save_teacher_academic_assignments(uuid,text,uuid[],uuid[]) from public, anon, authenticated;
grant execute on function public.save_teacher_academic_assignments(uuid,text,uuid[],uuid[]) to service_role;

create or replace function public.deactivate_teacher_profile(
  p_teacher_id uuid,
  p_actor_email text,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_role text;
  v_rows integer := 0;
begin
  select role into v_role
  from public.profiles
  where id = p_teacher_id and is_active = true
  for update;
  if not found then
    raise exception 'Mwalimu hayupo au akaunti yake tayari imezimwa.';
  end if;
  if lower(trim(coalesce(v_role,''))) not in
     ('mwalimu','teacher','head academic teacher','mkuu wa shule') then
    raise exception 'Profile iliyochaguliwa si ya mwalimu.';
  end if;

  update public.profiles set is_active = false where id = p_teacher_id;
  update public.teacher_credentials set is_active = false where profile_id = p_teacher_id;
  delete from public.teacher_sessions where profile_id = p_teacher_id;
  update public.teacher_form_subjects
  set is_active = false
  where profile_id = p_teacher_id and is_active = true;
  insert into public.teacher_profile_deactivation_audit
    (profile_id, actor_email, reason)
  values
    (p_teacher_id, coalesce(nullif(trim(p_actor_email),''),'secretary'),
     nullif(left(trim(coalesce(p_reason,'')),500),''));

  get diagnostics v_rows = row_count;
  return jsonb_build_object('teacher_id',p_teacher_id,'active',false);
end;
$$;

revoke all on function public.deactivate_teacher_profile(uuid,text,text) from public, anon, authenticated;
grant execute on function public.deactivate_teacher_profile(uuid,text,text) to service_role;
