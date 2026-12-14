
create schema if not exists private;

alter table public.student_registration_backup_20261106 enable row level security;
alter table public.student_registration_map enable row level security;

create or replace function private.refresh_student_registration_numbers()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  -- Rebuild each form's map from the authoritative student list.
  delete from public.student_registration_map;

  insert into public.student_registration_map
    (form, normalized_name, display_name, sex_group, old_student_numbers, new_student_number)
  with grouped as (
    select
      form,
      upper(regexp_replace(trim(student_name), '\s+', ' ', 'g')) as normalized_name,
      min(trim(student_name)) as display_name,
      array_agg(distinct student_number) filter (where student_number is not null) as old_numbers,
      bool_or(upper(trim(coalesce(sex,''))) in ('F','FEMALE','KE')) as has_female,
      bool_or(upper(trim(coalesce(sex,''))) in ('M','MALE','ME')) as has_male
    from public.results_school
    where nullif(trim(form),'') is not null
      and nullif(trim(student_name),'') is not null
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
      ) as seq
    from classified
  )
  select form, normalized_name, display_name, sex_group,
         coalesce(old_numbers, '{}'),
         'S3375/' || lpad(seq::text, 4, '0')
  from numbered;

  update public.results_school r
  set student_number = m.new_student_number
  from public.student_registration_map m
  where r.form = m.form
    and upper(regexp_replace(trim(r.student_name), '\s+', ' ', 'g')) = m.normalized_name
    and r.student_number is distinct from m.new_student_number;

  return null;
end;
$$;

revoke all on function private.refresh_student_registration_numbers() from public, anon, authenticated;

drop trigger if exists trg_refresh_student_registration_numbers on public.results_school;
create trigger trg_refresh_student_registration_numbers
after insert or update of student_name, sex, form
on public.results_school
for each statement
execute function private.refresh_student_registration_numbers();
