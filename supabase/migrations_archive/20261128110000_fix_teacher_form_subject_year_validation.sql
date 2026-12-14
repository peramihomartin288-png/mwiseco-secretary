-- Align teacher assignment year validation with the students and
-- student_subjects tables. The prior escaped \d expression rejected 2026.
alter table public.teacher_form_subjects
  drop constraint if exists teacher_form_subjects_academic_year_check;
alter table public.teacher_form_subjects
  add constraint teacher_form_subjects_academic_year_check
  check (academic_year ~ '^[0-9]{4}$');
