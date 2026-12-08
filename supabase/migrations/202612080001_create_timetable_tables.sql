-- Timetable generator schema for the Secretary app (2027)
create table if not exists public.timetables (
  id uuid primary key default gen_random_uuid(),
  form_id uuid not null references public.forms(id) on delete restrict,
  academic_year text not null default '2027' check (academic_year ~ '^20[0-9]{2}$'),
  stream_count smallint not null check (stream_count between 1 and 6),
  streams text[] not null,
  status text not null default 'draft' check (status in ('draft','published','archived')),
  created_by_email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz
);

create index if not exists timetables_form_year_status_idx
  on public.timetables (form_id, academic_year, status);

create table if not exists public.timetable_slots (
  id uuid primary key default gen_random_uuid(),
  timetable_id uuid not null references public.timetables(id) on delete cascade,
  allocation_id uuid references public.teaching_allocations_2027(id) on delete set null,
  stream text not null check (stream ~ '^[A-F]$'),
  day_of_week smallint not null check (day_of_week between 1 and 5),
  period_no smallint not null check (period_no between 1 and 10),
  start_time time not null,
  end_time time not null,
  subject_id uuid references public.subjects(id) on delete set null,
  subject_name text not null,
  teacher_profile_id uuid references public.profiles(id) on delete set null,
  teacher_name text not null,
  created_at timestamptz not null default now(),
  constraint timetable_slots_time_order check (end_time > start_time),
  constraint timetable_slots_unique_cell unique (timetable_id, stream, day_of_week, period_no)
);

create index if not exists timetable_slots_teacher_time_idx
  on public.timetable_slots (lower(trim(teacher_name)), day_of_week, period_no);

create index if not exists timetable_slots_timetable_stream_idx
  on public.timetable_slots (timetable_id, stream, day_of_week, period_no);

create index if not exists teaching_allocations_2027_subject_id_idx
  on public.teaching_allocations_2027 (subject_id);
create index if not exists teaching_allocations_2027_teacher_profile_id_idx
  on public.teaching_allocations_2027 (teacher_profile_id);
create index if not exists timetable_slots_allocation_id_idx
  on public.timetable_slots (allocation_id);
create index if not exists timetable_slots_subject_id_idx
  on public.timetable_slots (subject_id);
create index if not exists timetable_slots_teacher_profile_id_idx
  on public.timetable_slots (teacher_profile_id);

alter table public.timetables enable row level security;
alter table public.timetable_slots enable row level security;
-- The legacy allocation table is used by the Secretary edge-function proxy only.
-- Remove direct client grants and require the server-side Secretary session.
alter table public.teaching_allocations_2027 enable row level security;
revoke all on public.teaching_allocations_2027 from anon, authenticated;
grant select, insert, update, delete on public.teaching_allocations_2027 to service_role;

revoke all on public.timetables from anon, authenticated;
revoke all on public.timetable_slots from anon, authenticated;
grant select, insert, update, delete on public.timetables to service_role;
grant select, insert, update, delete on public.timetable_slots to service_role;
