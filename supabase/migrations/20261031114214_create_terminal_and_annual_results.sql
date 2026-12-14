
create table public.terminal_results (
  id uuid primary key default gen_random_uuid(),
  student_number text not null,
  student_name text not null,
  form text,
  year text,
  sex text,
  subjects jsonb not null default '{}'::jsonb,
  points text,
  division text,
  created_at timestamptz not null default now(),
  constraint terminal_results_subjects_object
    check (jsonb_typeof(subjects) = 'object')
);

create table public.annual_results (
  id uuid primary key default gen_random_uuid(),
  student_number text not null,
  student_name text not null,
  form text,
  year text,
  sex text,
  subjects jsonb not null default '{}'::jsonb,
  points text,
  division text,
  created_at timestamptz not null default now(),
  constraint annual_results_subjects_object
    check (jsonb_typeof(subjects) = 'object')
);

create index terminal_results_student_lookup_idx
  on public.terminal_results (student_number, form, year);
create index annual_results_student_lookup_idx
  on public.annual_results (student_number, form, year);

create or replace function public.calculate_subject_average()
returns trigger
language plpgsql
as $$
declare
  subject_key text;
  subject_value jsonb;
  first_mark numeric;
  second_mark numeric;
  first_field text := tg_argv[0];
  second_field text := tg_argv[1];
  updated_subjects jsonb := coalesce(new.subjects, '{}'::jsonb);
begin
  if jsonb_typeof(updated_subjects) <> 'object' then
    raise exception 'subjects must be a JSON object';
  end if;

  for subject_key, subject_value in
    select key, value from jsonb_each(updated_subjects)
  loop
    if jsonb_typeof(subject_value) <> 'object' then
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

      updated_subjects := jsonb_set(
        updated_subjects,
        array[subject_key, 'average'],
        to_jsonb((first_mark + second_mark) / 2),
        true
      );
    else
      updated_subjects := updated_subjects #- array[subject_key, 'average'];
    end if;
  end loop;

  new.subjects := updated_subjects;
  return new;
end;
$$;

create trigger terminal_results_average_trigger
before insert or update of subjects
on public.terminal_results
for each row
execute function public.calculate_subject_average('march', 'june');

create trigger annual_results_average_trigger
before insert or update of subjects
on public.annual_results
for each row
execute function public.calculate_subject_average('september', 'october');

alter table public.terminal_results enable row level security;
alter table public.annual_results enable row level security;

grant all privileges on table public.terminal_results to service_role;
grant all privileges on table public.annual_results to service_role;
