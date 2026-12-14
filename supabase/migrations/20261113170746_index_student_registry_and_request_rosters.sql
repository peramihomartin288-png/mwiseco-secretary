
create index if not exists students_import_batch_idx
  on public.students(import_batch_id) where import_batch_id is not null;
create index if not exists result_request_students_student_idx
  on public.result_request_students(student_id);
create index if not exists teacher_form_subjects_subject_idx
  on public.teacher_form_subjects(subject_id);
create index if not exists teacher_result_entries_student_idx
  on public.teacher_result_entries(student_id) where student_id is not null;
create index if not exists result_request_subjects_subject_idx
  on public.result_request_subjects(subject_id) where subject_id is not null;
create index if not exists teacher_notifications_request_idx
  on public.teacher_notifications(request_id) where request_id is not null;
create index if not exists teacher_notifications_request_subject_idx
  on public.teacher_notifications(request_subject_id) where request_subject_id is not null;
