-- Atomic, auditable Peramiho Assistance corrections for school results only.
-- This migration deliberately does not touch results_necta or public read policies.

create table if not exists public.peramiho_school_result_audit (
  id uuid primary key default gen_random_uuid(),
  approval_id uuid not null references public.peramiho_action_approvals(id),
  result_id uuid not null references public.results_school(id),
  actor_email text not null,
  reason text not null,
  before_subjects jsonb not null,
  after_subjects jsonb not null,
  created_at timestamptz not null default now(),
  rolled_back_at timestamptz
);

create index if not exists peramiho_school_result_audit_approval_idx
  on public.peramiho_school_result_audit(approval_id, created_at);

alter table public.peramiho_school_result_audit enable row level security;
revoke all on public.peramiho_school_result_audit from public, anon, authenticated;
grant all on public.peramiho_school_result_audit to service_role;

create or replace function public.peramiho_apply_school_result_approval(
  p_token text,
  p_approval_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private, extensions
as $$
declare
  v_hash text;
  v_email text;
  v_approval public.peramiho_action_approvals%rowtype;
  v_edit jsonb;
  v_row public.results_school%rowtype;
  v_count integer := 0;
  v_matches integer := 0;
  v_edits jsonb;
  v_reason text;
begin
  if p_token is null or p_token !~ '^[a-fA-F0-9]{64}$' then
    raise exception 'Kikao cha Secretary si sahihi' using errcode = '28000';
  end if;
  v_hash := encode(extensions.digest(p_token, 'sha256'), 'hex');

  select s.email into v_email
  from public.mwiseco_admin_sessions s
  where s.token_hash = v_hash
    and s.email = 'mwishowashambasec07@gmail.com'
    and s.expires_at > now()
  limit 1;
  if v_email is null then
    raise exception 'Kikao cha Secretary kimeisha au hakiruhusiwi' using errcode = '28000';
  end if;

  select * into v_approval
  from public.peramiho_action_approvals
  where id = p_approval_id
    and session_hash = v_hash
    and status = 'pending'
    and expires_at > now()
  for update;
  if not found then
    raise exception 'Ombi halipo, limeisha muda au limeshatumika' using errcode = 'P0002';
  end if;
  if v_approval.table_name <> 'results_school'
     or v_approval.operation <> 'update' then
    raise exception 'RPC hii inaruhusu marekebisho ya results_school pekee' using errcode = '22023';
  end if;

  v_edits := v_approval.values_json -> 'edits';
  if jsonb_typeof(v_edits) is distinct from 'array' then
    raise exception 'Orodha ya marekebisho lazima iwe JSON array' using errcode = '22023';
  end if;
  if jsonb_array_length(v_edits) < 1 or jsonb_array_length(v_edits) > 500 then
    raise exception 'Orodha ya marekebisho lazima iwe na wanafunzi 1 hadi 500' using errcode = '22023';
  end if;
  v_reason := nullif(btrim(v_approval.summary), '');
  if v_reason is null then
    raise exception 'Sababu ya marekebisho inahitajika' using errcode = '22023';
  end if;

  for v_edit in select value from jsonb_array_elements(v_edits)
  loop
    if jsonb_typeof(v_edit) <> 'object'
       or nullif(btrim(v_edit->>'student_number'), '') is null
       or nullif(btrim(v_edit->>'form'), '') is null
       or nullif(btrim(v_edit->>'year'), '') is null
       or nullif(btrim(v_edit->>'exam_type'), '') is null
       or jsonb_typeof(v_edit->'subjects') is distinct from 'object' then
      raise exception 'Kila marekebisho lazima liwe na namba ya mwanafunzi, kidato, mwaka, mtihani na subjects' using errcode = '22023';
    end if;
    if exists (
      select 1 from jsonb_each(v_edit->'subjects') s
      where case
        when jsonb_typeof(s.value) = 'number'
          then (s.value #>> '{}')::numeric < 0 or (s.value #>> '{}')::numeric > 100
        when jsonb_typeof(s.value) = 'string' then
          case
            when (s.value #>> '{}') ~ '^[A-Z][+-]?[[:space:]]*[|][[:space:]]*(100|[0-9]{1,2})([.][0-9]+)?$'
              then substring(s.value #>> '{}' from '[|][[:space:]]*([0-9]+([.][0-9]+)?)$')::numeric > 100
            else true
          end
        else true
      end
    ) then
      raise exception 'Kila alama ya somo lazima iwe namba kati ya 0 na 100' using errcode = '22023';
    end if;

    select count(*) into v_matches
    from public.results_school r
    where r.student_number = btrim(v_edit->>'student_number')
      and r.form = btrim(v_edit->>'form')
      and r.year = btrim(v_edit->>'year')
      and r.exam_type = btrim(v_edit->>'exam_type');
    if v_matches <> 1 then
      raise exception 'Rekodi ya mwanafunzi % lazima ilingane na rekodi moja tu; zilizopatikana: %', v_edit->>'student_number', v_matches using errcode = 'P0002';
    end if;

    select * into strict v_row
    from public.results_school r
    where r.student_number = btrim(v_edit->>'student_number')
      and r.form = btrim(v_edit->>'form')
      and r.year = btrim(v_edit->>'year')
      and r.exam_type = btrim(v_edit->>'exam_type')
    for update;

    if exists (
      select 1 from public.peramiho_school_result_audit a
      where a.approval_id = p_approval_id and a.result_id = v_row.id
    ) then
      raise exception 'Mwanafunzi amejirudia kwenye ombi hili: %', v_edit->>'student_number' using errcode = '22023';
    end if;

    update public.results_school
      set subjects = v_edit->'subjects'
    where id = v_row.id;

    insert into public.peramiho_school_result_audit
      (approval_id, result_id, actor_email, reason, before_subjects, after_subjects)
    values
      (p_approval_id, v_row.id, v_email, v_reason, coalesce(v_row.subjects,'{}'::jsonb), v_edit->'subjects');

    v_count := v_count + 1;
  end loop;

  update public.peramiho_action_approvals
  set status = 'approved', completed_at = now()
  where id = p_approval_id and status = 'pending';

  if not found then
    raise exception 'Approval imebadilika wakati wa utekelezaji' using errcode = '40001';
  end if;

  return jsonb_build_object('success', true, 'updated', v_count, 'approval_id', p_approval_id);
end;
$$;

create or replace function public.peramiho_rollback_school_result_approval(
  p_token text,
  p_approval_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private, extensions
as $$
declare
  v_hash text;
  v_email text;
  v_audit public.peramiho_school_result_audit%rowtype;
  v_count integer := 0;
  v_current jsonb;
begin
  if p_token is null or p_token !~ '^[a-fA-F0-9]{64}$' then
    raise exception 'Kikao cha Secretary si sahihi' using errcode = '28000';
  end if;
  v_hash := encode(extensions.digest(p_token, 'sha256'), 'hex');
  select s.email into v_email
  from public.mwiseco_admin_sessions s
  where s.token_hash = v_hash
    and s.email = 'mwishowashambasec07@gmail.com'
    and s.expires_at > now()
  limit 1;
  if v_email is null then
    raise exception 'Kikao cha Secretary kimeisha au hakiruhusiwi' using errcode = '28000';
  end if;

  perform 1 from public.peramiho_action_approvals a
  where a.id = p_approval_id and a.session_hash = v_hash and a.status = 'approved'
  for update;
  if not found then
    raise exception 'Approval haipo au haijakamilika' using errcode = 'P0002';
  end if;

  for v_audit in
    select * from public.peramiho_school_result_audit
    where approval_id = p_approval_id and rolled_back_at is null
    order by created_at desc
    for update
  loop
    select r.subjects into v_current from public.results_school r
    where r.id = v_audit.result_id for update;
    if not found then
      raise exception 'Rekodi % haipo; rollback ilisimamishwa', v_audit.result_id using errcode = 'P0002';
    end if;
    if v_current is distinct from v_audit.after_subjects then
      raise exception 'Rekodi % imebadilishwa tena baada ya approval; rollback ilisimamishwa', v_audit.result_id using errcode = '40001';
    end if;
    update public.results_school set subjects = v_audit.before_subjects where id = v_audit.result_id;
    update public.peramiho_school_result_audit set rolled_back_at = now() where id = v_audit.id;
    v_count := v_count + 1;
  end loop;
  return jsonb_build_object('success', true, 'rolled_back', v_count, 'approval_id', p_approval_id);
end;
$$;

revoke all on function public.peramiho_apply_school_result_approval(text,uuid) from public, anon, authenticated;
revoke all on function public.peramiho_rollback_school_result_approval(text,uuid) from public, anon, authenticated;
grant execute on function public.peramiho_apply_school_result_approval(text,uuid) to service_role;
grant execute on function public.peramiho_rollback_school_result_approval(text,uuid) to service_role;

            or substring(s.value #>> '{}' from '\\|\\s*([0-9]+(\\.[0-9]+)?)
    ) then
      raise exception 'Kila alama ya somo lazima iwe namba kati ya 0 na 100' using errcode = '22023';
    end if;

    select count(*) into v_matches
    from public.results_school r
    where r.student_number = btrim(v_edit->>'student_number')
      and r.form = btrim(v_edit->>'form')
      and r.year = btrim(v_edit->>'year')
      and r.exam_type = btrim(v_edit->>'exam_type');
    if v_matches <> 1 then
      raise exception 'Rekodi ya mwanafunzi % lazima ilingane na rekodi moja tu; zilizopatikana: %', v_edit->>'student_number', v_matches using errcode = 'P0002';
    end if;

    select * into strict v_row
    from public.results_school r
    where r.student_number = btrim(v_edit->>'student_number')
      and r.form = btrim(v_edit->>'form')
      and r.year = btrim(v_edit->>'year')
      and r.exam_type = btrim(v_edit->>'exam_type')
    for update;

    if exists (
      select 1 from public.peramiho_school_result_audit a
      where a.approval_id = p_approval_id and a.result_id = v_row.id
    ) then
      raise exception 'Mwanafunzi amejirudia kwenye ombi hili: %', v_edit->>'student_number' using errcode = '22023';
    end if;

    update public.results_school
      set subjects = v_edit->'subjects'
    where id = v_row.id;

    insert into public.peramiho_school_result_audit
      (approval_id, result_id, actor_email, reason, before_subjects, after_subjects)
    values
      (p_approval_id, v_row.id, v_email, v_reason, coalesce(v_row.subjects,'{}'::jsonb), v_edit->'subjects');

    v_count := v_count + 1;
  end loop;

  update public.peramiho_action_approvals
  set status = 'approved', completed_at = now()
  where id = p_approval_id and status = 'pending';

  if not found then
    raise exception 'Approval imebadilika wakati wa utekelezaji' using errcode = '40001';
  end if;

  return jsonb_build_object('success', true, 'updated', v_count, 'approval_id', p_approval_id);
end;
$$;

create or replace function public.peramiho_rollback_school_result_approval(
  p_token text,
  p_approval_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private, extensions
as $$
declare
  v_hash text;
  v_email text;
  v_audit public.peramiho_school_result_audit%rowtype;
  v_count integer := 0;
  v_current jsonb;
begin
  if p_token is null or p_token !~ '^[a-fA-F0-9]{64}$' then
    raise exception 'Kikao cha Secretary si sahihi' using errcode = '28000';
  end if;
  v_hash := encode(extensions.digest(p_token, 'sha256'), 'hex');
  select s.email into v_email
  from public.mwiseco_admin_sessions s
  where s.token_hash = v_hash
    and s.email = 'mwishowashambasec07@gmail.com'
    and s.expires_at > now()
  limit 1;
  if v_email is null then
    raise exception 'Kikao cha Secretary kimeisha au hakiruhusiwi' using errcode = '28000';
  end if;

  perform 1 from public.peramiho_action_approvals a
  where a.id = p_approval_id and a.session_hash = v_hash and a.status = 'approved'
  for update;
  if not found then
    raise exception 'Approval haipo au haijakamilika' using errcode = 'P0002';
  end if;

  for v_audit in
    select * from public.peramiho_school_result_audit
    where approval_id = p_approval_id and rolled_back_at is null
    order by created_at desc
    for update
  loop
    select r.subjects into v_current from public.results_school r
    where r.id = v_audit.result_id for update;
    if not found then
      raise exception 'Rekodi % haipo; rollback ilisimamishwa', v_audit.result_id using errcode = 'P0002';
    end if;
    if v_current is distinct from v_audit.after_subjects then
      raise exception 'Rekodi % imebadilishwa tena baada ya approval; rollback ilisimamishwa', v_audit.result_id using errcode = '40001';
    end if;
    update public.results_school set subjects = v_audit.before_subjects where id = v_audit.result_id;
    update public.peramiho_school_result_audit set rolled_back_at = now() where id = v_audit.id;
    v_count := v_count + 1;
  end loop;
  return jsonb_build_object('success', true, 'rolled_back', v_count, 'approval_id', p_approval_id);
end;
$$;

revoke all on function public.peramiho_apply_school_result_approval(text,uuid) from public, anon, authenticated;
revoke all on function public.peramiho_rollback_school_result_approval(text,uuid) from public, anon, authenticated;
grant execute on function public.peramiho_apply_school_result_approval(text,uuid) to service_role;
grant execute on function public.peramiho_rollback_school_result_approval(text,uuid) to service_role;
)::numeric > 100
        else true
      end
    ) then
      raise exception 'Kila alama ya somo lazima iwe namba kati ya 0 na 100' using errcode = '22023';
    end if;

    select count(*) into v_matches
    from public.results_school r
    where r.student_number = btrim(v_edit->>'student_number')
      and r.form = btrim(v_edit->>'form')
      and r.year = btrim(v_edit->>'year')
      and r.exam_type = btrim(v_edit->>'exam_type');
    if v_matches <> 1 then
      raise exception 'Rekodi ya mwanafunzi % lazima ilingane na rekodi moja tu; zilizopatikana: %', v_edit->>'student_number', v_matches using errcode = 'P0002';
    end if;

    select * into strict v_row
    from public.results_school r
    where r.student_number = btrim(v_edit->>'student_number')
      and r.form = btrim(v_edit->>'form')
      and r.year = btrim(v_edit->>'year')
      and r.exam_type = btrim(v_edit->>'exam_type')
    for update;

    if exists (
      select 1 from public.peramiho_school_result_audit a
      where a.approval_id = p_approval_id and a.result_id = v_row.id
    ) then
      raise exception 'Mwanafunzi amejirudia kwenye ombi hili: %', v_edit->>'student_number' using errcode = '22023';
    end if;

    update public.results_school
      set subjects = v_edit->'subjects'
    where id = v_row.id;

    insert into public.peramiho_school_result_audit
      (approval_id, result_id, actor_email, reason, before_subjects, after_subjects)
    values
      (p_approval_id, v_row.id, v_email, v_reason, coalesce(v_row.subjects,'{}'::jsonb), v_edit->'subjects');

    v_count := v_count + 1;
  end loop;

  update public.peramiho_action_approvals
  set status = 'approved', completed_at = now()
  where id = p_approval_id and status = 'pending';

  if not found then
    raise exception 'Approval imebadilika wakati wa utekelezaji' using errcode = '40001';
  end if;

  return jsonb_build_object('success', true, 'updated', v_count, 'approval_id', p_approval_id);
end;
$$;

create or replace function public.peramiho_rollback_school_result_approval(
  p_token text,
  p_approval_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private, extensions
as $$
declare
  v_hash text;
  v_email text;
  v_audit public.peramiho_school_result_audit%rowtype;
  v_count integer := 0;
  v_current jsonb;
begin
  if p_token is null or p_token !~ '^[a-fA-F0-9]{64}$' then
    raise exception 'Kikao cha Secretary si sahihi' using errcode = '28000';
  end if;
  v_hash := encode(extensions.digest(p_token, 'sha256'), 'hex');
  select s.email into v_email
  from public.mwiseco_admin_sessions s
  where s.token_hash = v_hash
    and s.email = 'mwishowashambasec07@gmail.com'
    and s.expires_at > now()
  limit 1;
  if v_email is null then
    raise exception 'Kikao cha Secretary kimeisha au hakiruhusiwi' using errcode = '28000';
  end if;

  perform 1 from public.peramiho_action_approvals a
  where a.id = p_approval_id and a.session_hash = v_hash and a.status = 'approved'
  for update;
  if not found then
    raise exception 'Approval haipo au haijakamilika' using errcode = 'P0002';
  end if;

  for v_audit in
    select * from public.peramiho_school_result_audit
    where approval_id = p_approval_id and rolled_back_at is null
    order by created_at desc
    for update
  loop
    select r.subjects into v_current from public.results_school r
    where r.id = v_audit.result_id for update;
    if not found then
      raise exception 'Rekodi % haipo; rollback ilisimamishwa', v_audit.result_id using errcode = 'P0002';
    end if;
    if v_current is distinct from v_audit.after_subjects then
      raise exception 'Rekodi % imebadilishwa tena baada ya approval; rollback ilisimamishwa', v_audit.result_id using errcode = '40001';
    end if;
    update public.results_school set subjects = v_audit.before_subjects where id = v_audit.result_id;
    update public.peramiho_school_result_audit set rolled_back_at = now() where id = v_audit.id;
    v_count := v_count + 1;
  end loop;
  return jsonb_build_object('success', true, 'rolled_back', v_count, 'approval_id', p_approval_id);
end;
$$;

revoke all on function public.peramiho_apply_school_result_approval(text,uuid) from public, anon, authenticated;
revoke all on function public.peramiho_rollback_school_result_approval(text,uuid) from public, anon, authenticated;
grant execute on function public.peramiho_apply_school_result_approval(text,uuid) to service_role;
grant execute on function public.peramiho_rollback_school_result_approval(text,uuid) to service_role;
