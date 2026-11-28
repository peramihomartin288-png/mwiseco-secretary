-- MWISECO Advanced Examination, Smart Markbook audit and workflow metadata.
-- Applied to project noenzruyiqlgymherpww; safe to re-run.

alter table public.result_requests
  add column if not exists workflow_status text not null default 'open',
  add column if not exists exam_date date,
  add column if not exists max_marks numeric(7,2) not null default 100,
  add column if not exists grading_scale jsonb not null default '[{"grade":"A","min":75,"max":100},{"grade":"B","min":65,"max":74.99},{"grade":"C","min":45,"max":64.99},{"grade":"D","min":30,"max":44.99},{"grade":"F","min":0,"max":29.99}]'::jsonb,
  add column if not exists submitted_at timestamptz,
  add column if not exists reviewed_at timestamptz,
  add column if not exists approved_at timestamptz,
  add column if not exists published_at timestamptz;

alter table public.result_requests drop constraint if exists result_requests_workflow_status_check;
alter table public.result_requests add constraint result_requests_workflow_status_check
  check (workflow_status in ('draft','open','submitted','reviewed','approved','published','closed'));
alter table public.result_requests drop constraint if exists result_requests_max_marks_check;
alter table public.result_requests add constraint result_requests_max_marks_check check (max_marks > 0 and max_marks <= 10000);
create index if not exists result_requests_workflow_idx on public.result_requests (year, form, workflow_status, created_at desc);

create table if not exists public.teacher_mark_audit (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null,
  request_subject_id uuid not null,
  profile_id uuid not null,
  student_id uuid,
  student_number text not null,
  previous_marks numeric,
  new_marks numeric not null,
  action text not null check (action in ('insert','update')),
  changed_at timestamptz not null default now()
);
create index if not exists teacher_mark_audit_request_idx on public.teacher_mark_audit (request_subject_id, changed_at desc);
create index if not exists teacher_mark_audit_profile_idx on public.teacher_mark_audit (profile_id, changed_at desc);
alter table public.teacher_mark_audit enable row level security;
revoke all on public.teacher_mark_audit from public, anon, authenticated;
grant all on public.teacher_mark_audit to service_role;

create or replace function public.audit_teacher_mark_change()
returns trigger language plpgsql security invoker set search_path = pg_catalog, public
as $$
begin
  insert into public.teacher_mark_audit
    (entry_id, request_subject_id, profile_id, student_id, student_number, previous_marks, new_marks, action)
  values
    (new.id, new.request_subject_id, new.profile_id, new.student_id, new.student_number,
     case when tg_op = 'UPDATE' then old.marks else null end,
     new.marks, case when tg_op = 'UPDATE' then 'update' else 'insert' end);
  return new;
end;
$$;
drop trigger if exists teacher_mark_audit_trigger on public.teacher_result_entries;
create trigger teacher_mark_audit_trigger after insert or update of marks on public.teacher_result_entries
for each row execute function public.audit_teacher_mark_change();
