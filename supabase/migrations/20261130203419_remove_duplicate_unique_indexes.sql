
alter table public.exam_centres
  drop constraint if exists exam_centres_id_key;

drop index if exists public.student_subjects_student_subject_year_uidx;
