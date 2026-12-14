-- Peramiho Assistance: private chat memory, learned knowledge, approvals and data activity.
create table if not exists public.peramiho_chat_messages (
  id bigint generated always as identity primary key,
  session_hash text not null,
  role text not null check (role in ('user','assistant')),
  content text not null,
  created_at timestamptz not null default now()
);
create index if not exists peramiho_chat_messages_session_created_idx
  on public.peramiho_chat_messages (session_hash, created_at desc);

create table if not exists public.peramiho_knowledge (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  content text not null,
  tags text[] not null default '{}',
  created_by text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists peramiho_knowledge_search_idx
  on public.peramiho_knowledge using gin (to_tsvector('simple', title || ' ' || content));

create table if not exists public.peramiho_action_approvals (
  id uuid primary key default gen_random_uuid(),
  session_hash text not null,
  operation text not null check (operation in ('update','delete')),
  table_name text not null,
  filters jsonb not null default '{}'::jsonb,
  values_json jsonb not null default '{}'::jsonb,
  summary text not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected','expired','failed')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '10 minutes',
  completed_at timestamptz
);
create index if not exists peramiho_action_approvals_session_idx
  on public.peramiho_action_approvals (session_hash, status, created_at desc);

create table if not exists public.peramiho_data_events (
  id bigint generated always as identity primary key,
  table_name text not null,
  operation text not null,
  created_at timestamptz not null default now()
);
create index if not exists peramiho_data_events_created_idx
  on public.peramiho_data_events (created_at desc);

alter table public.peramiho_chat_messages enable row level security;
alter table public.peramiho_knowledge enable row level security;
alter table public.peramiho_action_approvals enable row level security;
alter table public.peramiho_data_events enable row level security;

revoke all on public.peramiho_chat_messages, public.peramiho_knowledge,
  public.peramiho_action_approvals, public.peramiho_data_events from anon, authenticated;
grant all on public.peramiho_chat_messages, public.peramiho_knowledge,
  public.peramiho_action_approvals, public.peramiho_data_events to service_role;
grant usage, select on all sequences in schema public to service_role;

create or replace function public.peramiho_capture_data_event()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  insert into public.peramiho_data_events(table_name, operation)
  values (tg_table_name, tg_op);
  return coalesce(new, old);
end;
$$;
revoke all on function public.peramiho_capture_data_event() from public, anon, authenticated;
grant execute on function public.peramiho_capture_data_event() to service_role;

drop trigger if exists peramiho_data_event_results_school on public.results_school;
create trigger peramiho_data_event_results_school after insert or update or delete on public.results_school
for each statement execute function public.peramiho_capture_data_event();
drop trigger if exists peramiho_data_event_results_necta on public.results_necta;
create trigger peramiho_data_event_results_necta after insert or update or delete on public.results_necta
for each statement execute function public.peramiho_capture_data_event();
drop trigger if exists peramiho_data_event_announcements on public.announcements;
create trigger peramiho_data_event_announcements after insert or update or delete on public.announcements
for each statement execute function public.peramiho_capture_data_event();
drop trigger if exists peramiho_data_event_events on public.events;
create trigger peramiho_data_event_events after insert or update or delete on public.events
for each statement execute function public.peramiho_capture_data_event();
drop trigger if exists peramiho_data_event_result_requests on public.result_requests;
create trigger peramiho_data_event_result_requests after insert or update or delete on public.result_requests
for each statement execute function public.peramiho_capture_data_event();
