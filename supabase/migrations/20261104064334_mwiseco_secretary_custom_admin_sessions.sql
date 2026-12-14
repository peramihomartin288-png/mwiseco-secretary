create table if not exists public.mwiseco_admin_credentials (
  email text primary key,
  salt text not null,
  password_hash text not null,
  iterations integer not null default 310000 check (iterations between 100000 and 1000000),
  updated_at timestamptz not null default now()
);

create table if not exists public.mwiseco_admin_sessions (
  token_hash text primary key check (token_hash ~ '^[a-f0-9]{64}$'),
  email text not null,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create index if not exists mwiseco_admin_sessions_expiry_idx
  on public.mwiseco_admin_sessions (expires_at);

create table if not exists public.mwiseco_admin_login_attempts (
  id bigint generated always as identity primary key,
  ip_hash text not null,
  attempted_at timestamptz not null default now()
);

create index if not exists mwiseco_admin_login_attempts_ip_time_idx
  on public.mwiseco_admin_login_attempts (ip_hash, attempted_at desc);

alter table public.mwiseco_admin_credentials enable row level security;
alter table public.mwiseco_admin_sessions enable row level security;
alter table public.mwiseco_admin_login_attempts enable row level security;

revoke all on table public.mwiseco_admin_credentials from public, anon, authenticated;
revoke all on table public.mwiseco_admin_sessions from public, anon, authenticated;
revoke all on table public.mwiseco_admin_login_attempts from public, anon, authenticated;

grant all on table public.mwiseco_admin_credentials to service_role;
grant all on table public.mwiseco_admin_sessions to service_role;
grant all on table public.mwiseco_admin_login_attempts to service_role;
grant usage, select on sequence public.mwiseco_admin_login_attempts_id_seq to service_role;

alter table public.admin_settings alter column password drop not null;