
alter table public.student_subjects
  add column if not exists approval_status text not null default 'approved',
  add column if not exists approved_at timestamptz,
  add column if not exists approved_by text,
  add column if not exists approval_note text,
  add column if not exists import_batch_id uuid references public.student_import_batches(id) on delete set null;

alter table public.student_subjects
  drop constraint if exists student_subjects_approval_status_check;
alter table public.student_subjects
  add constraint student_subjects_approval_status_check
  check (approval_status in ('pending','approved','rejected'));

alter table public.student_subjects
  alter column approval_status set default 'pending';

create unique index if not exists student_subjects_student_subject_year_uidx
  on public.student_subjects(student_id, subject_id, academic_year);

insert into public.subjects (name)
select 'Computer Science'
where not exists (
  select 1 from public.subjects where lower(trim(name)) = 'computer science'
);
