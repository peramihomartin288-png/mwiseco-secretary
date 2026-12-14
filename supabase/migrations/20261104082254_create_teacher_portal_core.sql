
create table if not exists public.teacher_credentials (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  pin_salt text not null,
  pin_hash text not null,
  iterations integer not null default 310000 check (iterations between 100000 and 1000000),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.teacher_sessions (
  token_hash text primary key check (token_hash ~ '^[a-f0-9]{64}$'),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists teacher_sessions_profile_idx on public.teacher_sessions(profile_id);
create index if not exists teacher_sessions_expiry_idx on public.teacher_sessions(expires_at);

create table if not exists public.teacher_login_attempts (
  id bigint generated always as identity primary key,
  ip_hash text not null,
  attempted_at timestamptz not null default now()
);
create index if not exists teacher_login_attempts_ip_time_idx on public.teacher_login_attempts(ip_hash, attempted_at);

create table if not exists public.result_requests (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  exam_type text not null,
  form text not null,
  year text not null,
  instructions text,
  due_at timestamptz,
  status text not null default 'open' check (status in ('open','closed')),
  created_by text not null default 'secretary',
  created_at timestamptz not null default now()
);
create index if not exists result_requests_status_created_idx on public.result_requests(status, created_at desc);

create table if not exists public.result_request_subjects (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.result_requests(id) on delete cascade,
  subject_id uuid references public.subjects(id) on delete set null,
  subject_name text not null,
  assigned_profile_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (request_id, subject_name, assigned_profile_id)
);
create index if not exists result_request_subjects_assigned_idx on public.result_request_subjects(assigned_profile_id, request_id);

create table if not exists public.teacher_result_progress (
  id uuid primary key default gen_random_uuid(),
  request_subject_id uuid not null references public.result_request_subjects(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  students_total integer not null default 0 check (students_total >= 0),
  students_entered integer not null default 0 check (students_entered >= 0 and students_entered <= students_total),
  status text not null default 'in_progress' check (status in ('in_progress','completed')),
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (request_subject_id, profile_id)
);
create index if not exists teacher_result_progress_profile_idx on public.teacher_result_progress(profile_id, updated_at desc);

create table if not exists public.teacher_notifications (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  request_id uuid references public.result_requests(id) on delete cascade,
  request_subject_id uuid references public.result_request_subjects(id) on delete cascade,
  title text not null,
  message text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists teacher_notifications_profile_idx on public.teacher_notifications(profile_id, created_at desc);

alter table public.teacher_credentials enable row level security;
alter table public.teacher_sessions enable row level security;
alter table public.teacher_login_attempts enable row level security;
alter table public.result_requests enable row level security;
alter table public.result_request_subjects enable row level security;
alter table public.teacher_result_progress enable row level security;
alter table public.teacher_notifications enable row level security;

revoke all on public.teacher_credentials, public.teacher_sessions, public.teacher_login_attempts,
  public.result_requests, public.result_request_subjects, public.teacher_result_progress,
  public.teacher_notifications from anon, authenticated;
