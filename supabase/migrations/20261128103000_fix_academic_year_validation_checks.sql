-- Correct the academic-year regex: the prior escaped \d pattern matched
-- a literal backslash rather than four digits in PostgreSQL's regex engine.
alter table public.students
  drop constraint if exists students_academic_year_check;
alter table public.students
  add constraint students_academic_year_check
  check (academic_year ~ '^[0-9]{4}$');

alter table public.student_subjects
  drop constraint if exists student_subjects_academic_year_check;
alter table public.student_subjects
  add constraint student_subjects_academic_year_check
  check (academic_year ~ '^[0-9]{4}$');
