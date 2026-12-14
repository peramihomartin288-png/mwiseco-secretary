create or replace function public.secretary_import_school_results(
  p_token text,
  p_exam_type text,
  p_form text,
  p_year text,
  p_rows jsonb,
  p_replace_existing boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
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
$$;

revoke all on function public.secretary_import_school_results(text,text,text,text,jsonb,boolean) from public;
grant execute on function public.secretary_import_school_results(text,text,text,text,jsonb,boolean) to anon, authenticated;
