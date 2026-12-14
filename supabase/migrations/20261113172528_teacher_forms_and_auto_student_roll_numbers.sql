
-- Teacher form assignments live on profiles as requested. Existing subject remains the source of subjects.
alter table public.profiles
  add column if not exists forms text[] not null default '{}';

comment on column public.profiles.forms is
  'Class/form names this teacher is assigned to teach; subjects remain sourced from profiles.subject.';

-- Require a sex value for deterministic Female-then-Male alphabetical import ordering.
alter table public.students
  drop constraint if exists students_sex_required;
alter table public.students
  add constraint students_sex_required check (sex in ('F','M'));

create or replace function public.generate_student_roll_number()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  next_number integer;
begin
  if new.student_number is not null and length(trim(new.student_number)) > 0 then
    return new;
  end if;

  -- Serialize number assignment for each form and academic year.
  perform pg_advisory_xact_lock(hashtext(new.form_id::text || ':' || new.academic_year));

  select coalesce(max((regexp_match(student_number, '^[0-9]+$'))[1]::integer), 0) + 1
    into next_number
  from public.students
  where form_id = new.form_id
    and academic_year = new.academic_year;

  new.student_number := lpad(next_number::text, 3, '0');
  return new;
end;
$$;

drop trigger if exists students_generate_roll_number on public.students;
create trigger students_generate_roll_number
before insert on public.students
for each row execute function public.generate_student_roll_number();

comment on function public.generate_student_roll_number() is
  'Assigns sequential roll numbers per form/year. Bulk imports must be sorted Female first, then Male, alphabetically by full_name.';
