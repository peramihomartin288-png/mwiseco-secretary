-- Atomic, preview-verified approvals for Peramiho Assistance's reviewed write allowlist.
alter table public.peramiho_action_approvals
  add column if not exists preview_json jsonb not null default '{}'::jsonb;

create table if not exists public.peramiho_action_audit (
  id uuid primary key default gen_random_uuid(),
  approval_id uuid not null unique references public.peramiho_action_approvals(id),
  actor_email text not null,
  operation text not null check (operation in ('insert','update','delete')),
  table_name text not null,
  before_json jsonb,
  after_json jsonb,
  created_at timestamptz not null default now()
);

create index if not exists peramiho_action_audit_created_idx
  on public.peramiho_action_audit(created_at desc);

alter table public.peramiho_action_audit enable row level security;
revoke all on public.peramiho_action_audit from public, anon, authenticated;
grant all on public.peramiho_action_audit to service_role;

create or replace function public.peramiho_apply_action_approval(
  p_token text,
  p_approval_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, extensions
as $$
declare
  v_hash text;
  v_email text;
  v_approval public.peramiho_action_approvals%rowtype;
  v_allowed_columns text[];
  v_required_columns text[];
  v_filter_columns text[];
  v_key text;
  v_value text;
  v_where text := '';
  v_set text := '';
  v_insert_columns text := '';
  v_insert_values text := '';
  v_rows jsonb := '[]'::jsonb;
  v_target_tid tid;
  v_before jsonb;
  v_after jsonb;
  v_deleted boolean;
  v_error text;
begin
  if p_token is null or p_token !~ '^[a-fA-F0-9]{64}$' then
    return jsonb_build_object('success',false,'error','Kikao cha Secretary si sahihi.');
  end if;

  v_hash := encode(extensions.digest(p_token, 'sha256'), 'hex');

  select s.email into v_email
  from public.mwiseco_admin_sessions s
  where s.token_hash = v_hash
    and s.email = 'mwishowashambasec07@gmail.com'
    and s.expires_at > now()
  limit 1;

  if v_email is null then
    return jsonb_build_object('success',false,'error','Kikao cha Secretary kimeisha au hakiruhusiwi.');
  end if;

  select * into v_approval
  from public.peramiho_action_approvals
  where id = p_approval_id
    and session_hash = v_hash
    and status = 'pending'
    and expires_at > now()
  for update;

  if not found then
    return jsonb_build_object('success',false,'error','Ombi halipo, limeisha muda au limeshatumika.');
  end if;

  if v_approval.operation not in ('insert','update','delete') then
    return jsonb_build_object('success',false,'error','Aina ya ombi hairuhusiwi.');
  end if;

  -- School marks remain on their dedicated atomic approval/audit workflow.
  if v_approval.table_name = 'results_school' then
    return jsonb_build_object('success',false,'error','Marekebisho ya matokeo yanahitaji utaratibu maalumu wa uthibitisho.');
  end if;

  case v_approval.table_name
    when 'announcements' then
      v_allowed_columns := array['title','content','attachment_url'];
      v_required_columns := array['title','content'];
      v_filter_columns := array['id','title'];
    when 'events' then
      v_allowed_columns := array['title','description','event_date','image_url'];
      v_required_columns := array['title','event_date'];
      v_filter_columns := array['id','title','event_date'];
    when 'library' then
      v_allowed_columns := array['title','form','subject','file_type','file_url'];
      v_required_columns := array['title','form','subject','file_type','file_url'];
      v_filter_columns := array['id','title','form','subject'];
    when 'subjects' then
      v_allowed_columns := array['name'];
      v_required_columns := array['name'];
      v_filter_columns := array['id','name'];
    when 'forms' then
      v_allowed_columns := array['name'];
      v_required_columns := array['name'];
      v_filter_columns := array['id','name'];
    when 'exam_centres' then
      v_allowed_columns := array['school_number','year','region','total_passed','centre_gpa','div_1','div_2','div_3','div_4','div_0','exam_type','form'];
      v_required_columns := array['school_number','year','exam_type'];
      v_filter_columns := array['id','school_number','year','form','exam_type'];
    when 'report_info' then
      v_allowed_columns := array['form','exam_type','year','school_name','council_name','phone','email','postal_address','report_date','class_teacher_name','class_teacher_comment','headteacher_name','headteacher_comment','school_closed_date','school_open_date','return_items','class_teacher_signature','headteacher_signature'];
      v_required_columns := array[]::text[];
      v_filter_columns := array['id'];
      if v_approval.operation <> 'update' then
        return jsonb_build_object('success',false,'error','Taarifa za ripoti zinaweza kuhaririwa tu; kuongeza au kufuta hakuruhusiwi.');
      end if;
    when 'academic_notices' then
      v_allowed_columns := array['title','body','expires_at'];
      v_required_columns := array['title','body'];
      v_filter_columns := array['id','title'];
      if v_approval.operation = 'delete' then
        return jsonb_build_object('success',false,'error','Matangazo ya kitaaluma hayawezi kufutwa kupitia assistant; tumia usimamizi wa matangazo.');
      end if;
    when 'result_requests' then
      v_filter_columns := array['id','title'];
      if v_approval.operation = 'delete' then
        return jsonb_build_object('success',false,'error','Maombi ya matokeo hayawezi kufutwa kupitia assistant.');
      elsif v_approval.operation = 'insert' then
        v_allowed_columns := array['title','exam_type','form','year','instructions','due_at','exam_date','max_marks'];
        v_required_columns := array['title','exam_type','form','year'];
      else
        v_allowed_columns := array['title','instructions','due_at','exam_date'];
        v_required_columns := array[]::text[];
      end if;
    else
      return jsonb_build_object('success',false,'error','Jedwali hili haliruhusiwi kubadilishwa na Peramiho Assistance.');
  end case;

  if v_approval.operation = 'delete'
     and v_approval.table_name not in ('announcements','events','library') then
    return jsonb_build_object('success',false,'error','Ufutaji unaruhusiwa kwa matangazo, matukio na maktaba pekee.');
  end if;

  begin
    if v_approval.operation = 'insert' then
      if jsonb_typeof(v_approval.values_json) is distinct from 'object'
         or v_approval.values_json = '{}'::jsonb then
        raise exception 'Taarifa za kuingiza hazijakamilika.';
      end if;

      for v_key, v_value in
        select key, value #>> '{}' from jsonb_each(v_approval.values_json)
      loop
        if not (v_key = any(v_allowed_columns)) then
          raise exception 'Sehemu % hairuhusiwi kuingizwa.', v_key;
        end if;
        if v_value is not null and length(v_value) > 12000 then
          raise exception 'Thamani ya % imezidi urefu unaoruhusiwa.', v_key;
        end if;
        v_insert_columns := concat_ws(', ', nullif(v_insert_columns,''), format('%I',v_key));
        v_insert_values := concat_ws(', ', nullif(v_insert_values,''), format('%L',v_value));
      end loop;

      foreach v_key in array v_required_columns loop
        if not (v_approval.values_json ? v_key)
           or v_approval.values_json -> v_key = 'null'::jsonb
           or coalesce(v_approval.values_json ->> v_key,'') = '' then
          raise exception 'Taarifa ya lazima % haipo.', v_key;
        end if;
      end loop;

      execute format(
        'insert into public.%I as t (%s) values (%s) returning to_jsonb(t)',
        v_approval.table_name, v_insert_columns, v_insert_values
      ) into v_after;

      v_before := null;
    else
      if jsonb_typeof(v_approval.filters) is distinct from 'object'
         or v_approval.filters = '{}'::jsonb then
        raise exception 'Vigezo vya rekodi lengwa vinahitajika.';
      end if;

      for v_key, v_value in
        select key, value #>> '{}' from jsonb_each(v_approval.filters)
      loop
        if not (v_key = any(v_filter_columns)) then
          raise exception 'Kigezo % hakiruhusiwi kwenye jedwali hili.', v_key;
        end if;
        if v_value is null or length(v_value) > 200 then
          raise exception 'Thamani ya kigezo % si sahihi.', v_key;
        end if;
        v_where := concat_ws(' AND ', nullif(v_where,''), format('(to_jsonb(t)->>%L) = %L',v_key,v_value));
      end loop;

      execute format(
        'select coalesce(jsonb_agg(jsonb_build_object(''tid'',s._peramiho_tid,''data'',to_jsonb(s)-''_peramiho_tid'')), ''[]''::jsonb)
           from (select t.ctid::text as _peramiho_tid, t.* from public.%I as t where %s for update limit 2) as s',
        v_approval.table_name, v_where
      ) into v_rows;

      if jsonb_array_length(v_rows) <> 1 then
        raise exception 'Vigezo vya ombi vinapaswa kulenga rekodi moja tu; rekodi zilizopatikana: %.',
          jsonb_array_length(v_rows);
      end if;

      v_before := v_rows -> 0 -> 'data';
      v_target_tid := (v_rows -> 0 ->> 'tid')::tid;
      if v_approval.preview_json -> 'before' is null
         or v_approval.preview_json -> 'before' is distinct from v_before then
        raise exception 'Rekodi imebadilika tangu ilipoonyeshwa. Tengeneza ombi jipya na uhakiki upya.';
      end if;

      if v_approval.operation = 'update' then
        if jsonb_typeof(v_approval.values_json) is distinct from 'object'
           or v_approval.values_json = '{}'::jsonb then
          raise exception 'Hakuna sehemu za kubadilisha zilizotolewa.';
        end if;

        for v_key, v_value in
          select key, value #>> '{}' from jsonb_each(v_approval.values_json)
        loop
          if not (v_key = any(v_allowed_columns)) then
            raise exception 'Sehemu % hairuhusiwi kubadilishwa.', v_key;
          end if;
          if v_value is not null and length(v_value) > 12000 then
            raise exception 'Thamani ya % imezidi urefu unaoruhusiwa.', v_key;
          end if;
          v_set := concat_ws(', ', nullif(v_set,''), format('%I = %L',v_key,v_value));
        end loop;

        execute format(
          'update public.%I as t set %s where t.ctid = %L::tid returning to_jsonb(t)',
          v_approval.table_name, v_set, v_target_tid::text
        ) into v_after;

        if v_after is null then
          raise exception 'Rekodi haikubadilishwa.';
        end if;
      else
        execute format(
          'delete from public.%I as t where t.ctid = %L::tid returning true',
          v_approval.table_name, v_target_tid::text
        ) into v_deleted;
        if v_deleted is distinct from true then
          raise exception 'Rekodi haikufutwa.';
        end if;
        v_after := null;
      end if;
    end if;

    insert into public.peramiho_action_audit
      (approval_id, actor_email, operation, table_name, before_json, after_json)
    values
      (p_approval_id, v_email, v_approval.operation, v_approval.table_name, v_before, v_after);

    update public.peramiho_action_approvals
    set status = 'approved', completed_at = now()
    where id = p_approval_id and status = 'pending';

    if not found then
      raise exception 'Ombi limeshughulikiwa na ombi jingine.';
    end if;

    return jsonb_build_object(
      'success',true,
      'approval_id',p_approval_id,
      'operation',v_approval.operation,
      'table_name',v_approval.table_name
    );
  exception when others then
    get stacked diagnostics v_error = message_text;
    update public.peramiho_action_approvals
    set status = 'failed', completed_at = now()
    where id = p_approval_id and status = 'pending';
    return jsonb_build_object('success',false,'error',left(coalesce(v_error,'Hitilafu ya database.'),400));
  end;
end;
$$;

revoke all on function public.peramiho_apply_action_approval(text,uuid) from public, anon, authenticated;
grant execute on function public.peramiho_apply_action_approval(text,uuid) to service_role;
