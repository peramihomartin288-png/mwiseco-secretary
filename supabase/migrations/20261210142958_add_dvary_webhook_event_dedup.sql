
create table if not exists public.payment_webhook_events (
  provider text not null,
  event_id text not null,
  event_type text not null,
  processed_at timestamptz not null default now(),
  constraint payment_webhook_events_provider_event_key unique (provider, event_id)
);

alter table public.payment_webhook_events enable row level security;
revoke all on table public.payment_webhook_events from anon, authenticated;

alter table public.payment_orders
  alter column provider set default 'dvary';
