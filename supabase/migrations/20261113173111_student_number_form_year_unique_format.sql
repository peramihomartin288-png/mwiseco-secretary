
create or replace function public.generate_student_roll_number()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  next_number integer;
  form_label text;
begin
  if new.student_number is not null and length(trim(new.student_number)) > 0 then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtext(new.form_id::text || ':' || new.academic_year));
  select upper(regexp_replace(coalesce(name,'FORM'), '[^A-Za-z0-9]+', '', 'g'))
    into form_label from public.forms where id = new.form_id;
  select coalesce(max((regexp_match(student_number, '([0-9]+)$'))[1]::integer), 0) + 1
    into next_number
  from public.students
  where form_id = new.form_id and academic_year = new.academic_year;
  new.student_number := coalesce(nullif(form_label,''),'FORM') || '-' || new.academic_year || '-' || lpad(next_number::text, 3, '0');
  return new;
end;
$$;
