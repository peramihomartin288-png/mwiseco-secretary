-- Teacher-entered marks are staged until the school confirms the canonical
-- destination/result calculation workflow. No existing results tables are changed.
create table if not exists public.teacher_result_entries (
  id uuid primary key default gen_random_uuid(),
  request_subject_id uuid not null references public.result_request_subjects(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  student_number text not null,
  student_name text not null,
  marks numeric(5,2) not null check (marks >= 0 and marks <= 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (request_subject_id, student_number)
);
create index if not exists teacher_result_entries_profile_idx
  on public.teacher_result_entries(profile_id);
alter table public.teacher_result_entries enable row level security;
revoke all on public.teacher_result_entries from anon, authenticated;