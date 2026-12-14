
create or replace function public.calculate_subject_average()
returns trigger
language plpgsql
set search_path = ''
as $function$
declare
  subject_key text;
  subject_value jsonb;
  first_mark numeric;
  second_mark numeric;
  first_field text := tg_argv[0];
  second_field text := tg_argv[1];
  updated_subjects jsonb := coalesce(new.subjects, '{}'::jsonb);
begin
  if pg_catalog.jsonb_typeof(updated_subjects) <> 'object' then
    raise exception 'subjects must be a JSON object';
  end if;

  for subject_key, subject_value in
    select key, value from pg_catalog.jsonb_each(updated_subjects)
  loop
    if pg_catalog.jsonb_typeof(subject_value) <> 'object' then
      raise exception 'Each subject entry must be a JSON object';
    end if;

    if subject_value ? first_field and subject_value ? second_field
       and subject_value->>first_field is not null
       and subject_value->>second_field is not null then
      begin
        first_mark := (subject_value->>first_field)::numeric;
        second_mark := (subject_value->>second_field)::numeric;
      exception when invalid_text_representation then
        raise exception 'Marks for subject % must be numeric', subject_key;
      end;

      updated_subjects := pg_catalog.jsonb_set(
        updated_subjects,
        array[subject_key, 'average'],
        pg_catalog.to_jsonb((first_mark + second_mark) / 2),
        true
      );
    else
      updated_subjects := updated_subjects #- array[subject_key, 'average'];
    end if;
  end loop;

  new.subjects := updated_subjects;
  return new;
end;
$function$;
