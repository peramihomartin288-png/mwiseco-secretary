
-- Student registry and teacher assignment foundation for the existing results-request workflow.
create table if not exists public.student_import_batches (
  id uuid primary key default gen_random_uuid(),
  file_name text not null,
  academic_year text not null default to_char(current_date, 'YYYY'),
  created_by text not null default 'secretary',
  total_rows integer not null default 0 check (total_rows >= 0),
  imported_rows integer not null default 0 check (imported_rows >= 0),
  skipped_rows integer not null default 0 check (skipped_rows >= 0),
  status text not null default 'completed' check (status in ('processing','completed','failed')),
  created_at timestamptz not null default now()
);

create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  student_number text not null unique,
  full_name text not null check (length(trim(full_name)) between 2 and 180),
  form_id uuid not null references public.forms(id) on delete restrict,
  academic_year text not null default to_char(current_date, 'YYYY')
    check (academic_year ~ '^\\d{4}$'),
  sex text check (sex is null or sex in ('M','F')),
  is_active boolean not null default true,
  import_batch_id uuid references public.student_import_batches(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint students_number_nonempty check (length(trim(student_number)) between 1 and 80)
);

create index if not exists students_form_year_active_idx
  on public.students(form_id, academic_year, is_active, full_name);

create table if not exists public.student_subjects (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete restrict,
  academic_year text not null default to_char(current_date, 'YYYY')
    check (academic_year ~ '^\\d{4}$'),
  created_at timestamptz not null default now(),
  unique (student_id, subject_id, academic_year)
);

create index if not exists student_subjects_subject_year_idx
  on public.student_subjects(subject_id, academic_year, student_id);

create table if not exists public.teacher_form_subjects (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  form_id uuid not null references public.forms(id) on delete restrict,
  subject_id uuid not null references public.subjects(id) on delete restrict,
  academic_year text not null default to_char(current_date, 'YYYY')
    check (academic_year ~ '^\\d{4}$'),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (profile_id, form_id, subject_id, academic_year)
);

create index if not exists teacher_form_subjects_lookup_idx
  on public.teacher_form_subjects(form_id, subject_id, academic_year, is_active);

-- Freeze the roster at request time so later student edits do not silently change an active assessment.
create table if not exists public.result_request_students (
  id uuid primary key default gen_random_uuid(),
  request_subject_id uuid not null references public.result_request_subjects(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete restrict,
  student_number text not null,
  student_name text not null,
  created_at timestamptz not null default now(),
  unique (request_subject_id, student_id),
  unique (request_subject_id, student_number)
);

create index if not exists result_request_students_roster_idx
  on public.result_request_students(request_subject_id, student_name);

alter table public.teacher_result_entries
  add column if not exists student_id uuid references public.students(id) on delete set null;

-- The teacher API will continue using its existing custom-session Edge Function.
-- Do not expose these student/mark tables directly to browser roles.
alter table public.student_import_batches enable row level security;
alter table public.students enable row level security;
alter table public.student_subjects enable row level security;
alter table public.teacher_form_subjects enable row level security;
alter table public.result_request_students enable row level security;

revoke all on public.student_import_batches, public.students, public.student_subjects,
  public.teacher_form_subjects, public.result_request_students from anon, authenticated;
grant all on public.student_import_batches, public.students, public.student_subjects,
  public.teacher_form_subjects, public.result_request_students to service_role;

-- Realtime publication is used for notification delivery; clients still need a safe
-- authenticated subscription path before they can read individual notification rows.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'teacher_notifications'
  ) then
    alter publication supabase_realtime add table public.teacher_notifications;
  end if;
end $$;
