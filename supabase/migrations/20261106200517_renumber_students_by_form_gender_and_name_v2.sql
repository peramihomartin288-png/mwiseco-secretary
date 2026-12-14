
create table if not exists public.student_registration_backup_20261106 (
  source_table text not null,
  source_row_id text,
  old_student_number text,
  form text,
  student_name text,
  sex text,
  backed_up_at timestamptz not null default now()
);

insert into public.student_registration_backup_20261106
(source_table, source_row_id, old_student_number, form, student_name, sex)
select 'results_school', id::text, student_number, form, student_name, sex from public.results_school
union all
select 'annual_results', id::text, student_number, form, student_name, sex from public.annual_results
union all
select 'terminal_results', id::text, student_number, form, student_name, sex from public.terminal_results;

create table if not exists public.student_registration_map (
  form text not null,
  normalized_name text not null,
  display_name text not null,
  sex_group text not null,
  old_student_numbers text[] not null default '{}',
  new_student_number text not null,
  created_at timestamptz not null default now(),
  primary key (form, normalized_name),
  unique (form, new_student_number)
);

truncate table public.student_registration_map;

with all_students as (
  select form, student_number, student_name, sex from public.results_school
  union all select form, student_number, student_name, sex from public.annual_results
  union all select form, student_number, student_name, sex from public.terminal_results
),
grouped as (
  select
    form,
    upper(regexp_replace(trim(student_name), '\s+', ' ', 'g')) as normalized_name,
    min(trim(student_name)) as display_name,
    array_agg(distinct student_number) filter (where student_number is not null) as old_numbers,
    bool_or(upper(trim(coalesce(sex,''))) in ('F','FEMALE','KE')) as has_female,
    bool_or(upper(trim(coalesce(sex,''))) in ('M','MALE','ME')) as has_male
  from all_students
  where nullif(trim(form),'') is not null and nullif(trim(student_name),'') is not null
  group by form, upper(regexp_replace(trim(student_name), '\s+', ' ', 'g'))
),
classified as (
  select *,
    case when has_female and not has_male then 'F'
         when has_male and not has_female then 'M'
         else 'U' end as sex_group
  from grouped
),
numbered as (
  select *,
    row_number() over (
      partition by form
      order by case sex_group when 'F' then 1 when 'M' then 2 else 3 end,
               normalized_name collate "C"
    ) as new_seq
  from classified
)
insert into public.student_registration_map
(form, normalized_name, display_name, sex_group, old_student_numbers, new_student_number)
select form, normalized_name, display_name, sex_group,
       coalesce(old_numbers, '{}'),
       'S3375/' || lpad(new_seq::text, 4, '0')
from numbered;

update public.results_school t set student_number = m.new_student_number
from public.student_registration_map m
where t.form=m.form and upper(regexp_replace(trim(t.student_name), '\s+', ' ', 'g'))=m.normalized_name
  and t.student_number is distinct from m.new_student_number;

update public.annual_results t set student_number = m.new_student_number
from public.student_registration_map m
where t.form=m.form and upper(regexp_replace(trim(t.student_name), '\s+', ' ', 'g'))=m.normalized_name
  and t.student_number is distinct from m.new_student_number;

update public.terminal_results t set student_number = m.new_student_number
from public.student_registration_map m
where t.form=m.form and upper(regexp_replace(trim(t.student_name), '\s+', ' ', 'g'))=m.normalized_name
  and t.student_number is distinct from m.new_student_number;
