create or replace function public.calculate_total_average()
returns trigger
language plpgsql
set search_path = 'public', 'pg_temp'
as $function$
declare
  v_total numeric := 0;
  v_count integer := 0;
  v_val numeric;
  v_key text;
  v_val_json jsonb;
  v_text text;
  v_first numeric;
  v_second numeric;
  v_first_valid boolean;
  v_second_valid boolean;
begin
  for v_key, v_val_json in
    select * from jsonb_each(coalesce(new.subjects, '{}'::jsonb))
  loop
    if tg_table_name = 'terminal_results' then
      v_first_valid := coalesce((v_val_json->>'march') ~ '^[0-9]+([.][0-9]+)?$', false);
      v_second_valid := coalesce((v_val_json->>'june') ~ '^[0-9]+([.][0-9]+)?$', false);
      if v_first_valid or v_second_valid then
        v_first := case when v_first_valid then (v_val_json->>'march')::numeric else 0 end;
        v_second := case when v_second_valid then (v_val_json->>'june')::numeric else 0 end;
        v_val := (v_first + v_second) / 2;
      else
        v_val := null;
      end if;
    elsif tg_table_name = 'annual_results' then
      v_first_valid := coalesce((v_val_json->>'october') ~ '^[0-9]+([.][0-9]+)?$', false);
      v_second_valid := coalesce((v_val_json->>'december') ~ '^[0-9]+([.][0-9]+)?$', false);
      if v_first_valid or v_second_valid then
        v_first := case when v_first_valid then (v_val_json->>'october')::numeric else 0 end;
        v_second := case when v_second_valid then (v_val_json->>'december')::numeric else 0 end;
        v_val := (v_first + v_second) / 2;
      else
        v_val := null;
      end if;
    else
      v_text := case
        when jsonb_typeof(v_val_json) = 'string' then btrim(v_val_json #>> '{}')
        when jsonb_typeof(v_val_json) = 'number' then v_val_json::text
        else null
      end;
      if v_text ~ '^[0-9]+([.][0-9]+)?$' then
        v_val := v_text::numeric;
      elsif v_text ~ '^[A-F][[:space:]]*[|][[:space:]]*[0-9]+([.][0-9]+)?$' then
        v_val := substring(v_text from '[|][[:space:]]*([0-9]+([.][0-9]+)?)$')::numeric;
      else
        v_val := null;
      end if;
    end if;
    if v_val is not null then
      v_total := v_total + v_val;
      v_count := v_count + 1;
    end if;
  end loop;
  if v_count > 0 then
    new.total_average := round(v_total / v_count, 2);
  else
    new.total_average := null;
  end if;
  return new;
end;
$function$;

-- Re-run the existing BEFORE trigger for rows with no calculated average.
-- This updates only the derived average; official marks and student identities stay unchanged.
update public.results_school
set subjects = subjects
where total_average is null
  and subjects is not null
  and jsonb_typeof(subjects) = 'object';
