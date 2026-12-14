create table if not exists public.teacher_free_trials (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint teacher_free_trials_valid_period check (ends_at > starts_at)
);
alter table public.teacher_free_trials enable row level security;
revoke all on public.teacher_free_trials from anon, authenticated;
grant all on public.teacher_free_trials to service_role;
insert into public.teacher_free_trials (profile_id, starts_at, ends_at)
select tc.profile_id, now(), timestamptz '2027-07-05 23:59:59.999+03'
from public.teacher_credentials tc
on conflict (profile_id) do update
set starts_at = excluded.starts_at,
    ends_at = excluded.ends_at;