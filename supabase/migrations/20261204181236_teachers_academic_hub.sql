-- MWISECO Teachers Academic Hub: subject groups, teaching resources, lesson plans, assessments and notices.
create table if not exists public.academic_subject_groups (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects(id) on delete restrict,
  title text not null check (char_length(trim(title)) between 2 and 100),
  description text not null default '' check (char_length(description) <= 1000),
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.academic_group_members (
  group_id uuid not null references public.academic_subject_groups(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  member_role text not null default 'member' check (member_role in ('admin','member')),
  joined_at timestamptz not null default now(),
  primary key (group_id, profile_id)
);
create table if not exists public.academic_resources (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.academic_subject_groups(id) on delete cascade,
  uploaded_by uuid not null references public.profiles(id) on delete restrict,
  title text not null check (char_length(trim(title)) between 2 and 160),
  description text not null default '' check (char_length(description) <= 1000),
  resource_type text not null default 'link' check (resource_type in ('link','video','document')),
  resource_url text not null check (resource_url ~ '^https://'),
  created_at timestamptz not null default now()
);
create table if not exists public.academic_lesson_plans (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.academic_subject_groups(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete restrict,
  title text not null check (char_length(trim(title)) between 2 and 160),
  topic text not null default '' check (char_length(topic) <= 200),
  objectives text[] not null default '{}',
  content text not null check (char_length(trim(content)) between 2 and 12000),
  lesson_date date,
  duration_minutes integer not null default 40 check (duration_minutes between 10 and 240),
  status text not null default 'published' check (status in ('draft','published')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.academic_assessments (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.academic_subject_groups(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete restrict,
  title text not null check (char_length(trim(title)) between 2 and 160),
  assessment_type text not null check (assessment_type in ('quiz','test','exam','assignment')),
  instructions text not null default '' check (char_length(instructions) <= 6000),
  due_at timestamptz,
  max_score numeric(8,2) not null default 100 check (max_score > 0 and max_score <= 10000),
  status text not null default 'published' check (status in ('draft','published')),
  created_at timestamptz not null default now()
);
create table if not exists public.academic_notices (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references public.profiles(id) on delete restrict,
  title text not null check (char_length(trim(title)) between 2 and 160),
  body text not null check (char_length(trim(body)) between 2 and 6000),
  published_at timestamptz not null default now(),
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists academic_group_members_profile_idx on public.academic_group_members(profile_id, joined_at desc);
create index if not exists academic_resources_group_idx on public.academic_resources(group_id, created_at desc);
create index if not exists academic_lesson_plans_group_idx on public.academic_lesson_plans(group_id, lesson_date desc nulls last);
create index if not exists academic_assessments_group_idx on public.academic_assessments(group_id, due_at asc nulls last);
create index if not exists academic_notices_published_idx on public.academic_notices(published_at desc);
alter table public.academic_subject_groups enable row level security;
alter table public.academic_group_members enable row level security;
alter table public.academic_resources enable row level security;
alter table public.academic_lesson_plans enable row level security;
alter table public.academic_assessments enable row level security;
alter table public.academic_notices enable row level security;
revoke all on public.academic_subject_groups, public.academic_group_members, public.academic_resources,
  public.academic_lesson_plans, public.academic_assessments, public.academic_notices from anon, authenticated;
grant all on public.academic_subject_groups, public.academic_group_members, public.academic_resources,
  public.academic_lesson_plans, public.academic_assessments, public.academic_notices to service_role;
