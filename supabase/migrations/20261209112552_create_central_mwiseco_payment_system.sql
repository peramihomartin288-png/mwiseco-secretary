
create table if not exists public.payment_plans (
  code text primary key check (code in ('teacher_terminal','teacher_annual','secretary_terminal','secretary_annual')),
  subscriber_type text not null check (subscriber_type in ('teacher','secretary')),
  display_name text not null,
  amount_tzs integer not null check (amount_tzs > 0),
  duration_months integer not null check (duration_months in (6,12)),
  currency text not null default 'TZS' check (currency = 'TZS'),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.payment_plans (code, subscriber_type, display_name, amount_tzs, duration_months)
values
  ('teacher_terminal','teacher','Teacher - Terminal (miezi 6)',1500,6),
  ('teacher_annual','teacher','Teacher - Annual (miezi 12)',2000,12),
  ('secretary_terminal','secretary','Secretary - Terminal (miezi 6)',5000,6),
  ('secretary_annual','secretary','Secretary - Annual (miezi 12)',8000,12)
on conflict (code) do nothing;

create table if not exists public.mwiseco_payment_settings (
  setting_key text primary key check (setting_key = 'default'),
  recipient_display_name text not null default 'Martin Isaya Peramiho',
  currency text not null default 'TZS' check (currency = 'TZS'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.mwiseco_payment_settings (setting_key, recipient_display_name)
values ('default','Martin Isaya Peramiho')
on conflict (setting_key) do nothing;

create table if not exists public.payment_orders (
  id uuid primary key default gen_random_uuid(),
  order_reference text not null unique default ('MWI-' || upper(encode(gen_random_bytes(6), 'hex'))),
  subscriber_type text not null check (subscriber_type in ('teacher','secretary')),
  subscriber_id uuid null references public.profiles(id) on delete restrict,
  created_from_app text not null check (created_from_app in ('teacher','secretary')),
  plan_code text not null references public.payment_plans(code),
  amount_tzs integer not null check (amount_tzs > 0),
  duration_months integer not null check (duration_months in (6,12)),
  currency text not null default 'TZS' check (currency = 'TZS'),
  provider text not null default 'azampay' check (provider = 'azampay'),
  status text not null default 'created' check (status in ('created','pending','paid','failed','cancelled','expired')),
  provider_external_id text not null unique,
  provider_transaction_id text null,
  provider_reference text null,
  checkout_url text null,
  payer_phone text null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 minutes'),
  paid_at timestamptz null,
  failure_reason text null,
  constraint payment_orders_subscriber_check check (
    (subscriber_type = 'teacher' and subscriber_id is not null)
    or (subscriber_type = 'secretary' and subscriber_id is null)
  )
);

create unique index if not exists payment_orders_provider_tx_unique
  on public.payment_orders(provider, provider_transaction_id)
  where provider_transaction_id is not null;

create index if not exists payment_orders_subscriber_created_idx
  on public.payment_orders(subscriber_type, subscriber_id, created_at desc);

create table if not exists public.payment_subscriptions (
  id uuid primary key default gen_random_uuid(),
  subscriber_type text not null check (subscriber_type in ('teacher','secretary')),
  subscriber_id uuid null references public.profiles(id) on delete restrict,
  plan_code text not null references public.payment_plans(code),
  payment_order_id uuid not null unique references public.payment_orders(id) on delete restrict,
  amount_tzs integer not null check (amount_tzs > 0),
  duration_months integer not null check (duration_months in (6,12)),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint payment_subscriptions_period_check check (ends_at > starts_at),
  constraint payment_subscriptions_subscriber_check check (
    (subscriber_type = 'teacher' and subscriber_id is not null)
    or (subscriber_type = 'secretary' and subscriber_id is null)
  )
);

create index if not exists payment_subscriptions_teacher_lookup_idx
  on public.payment_subscriptions(subscriber_id, ends_at desc)
  where subscriber_type = 'teacher';

create index if not exists payment_subscriptions_secretary_lookup_idx
  on public.payment_subscriptions(ends_at desc)
  where subscriber_type = 'secretary';

alter table public.payment_plans enable row level security;
alter table public.mwiseco_payment_settings enable row level security;
alter table public.payment_orders enable row level security;
alter table public.payment_subscriptions enable row level security;

revoke all on public.payment_plans from anon, authenticated;
revoke all on public.mwiseco_payment_settings from anon, authenticated;
revoke all on public.payment_orders from anon, authenticated;
revoke all on public.payment_subscriptions from anon, authenticated;

grant all on public.payment_plans to service_role;
grant all on public.mwiseco_payment_settings to service_role;
grant all on public.payment_orders to service_role;
grant all on public.payment_subscriptions to service_role;

create or replace function public.complete_mwiseco_payment(
  p_order_id uuid,
  p_provider_transaction_id text,
  p_provider_reference text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_order public.payment_orders%rowtype;
  v_existing_subscription public.payment_subscriptions%rowtype;
  v_last_end timestamptz;
  v_starts_at timestamptz;
  v_ends_at timestamptz;
  v_subscription_id uuid;
begin
  if p_provider_transaction_id is null or length(trim(p_provider_transaction_id)) = 0 then
    raise exception 'Provider transaction ID is required';
  end if;

  select * into v_order
  from public.payment_orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'Payment order not found';
  end if;

  if v_order.status = 'paid' then
    select * into v_existing_subscription
    from public.payment_subscriptions
    where payment_order_id = v_order.id
    limit 1;

    return jsonb_build_object(
      'ok', true,
      'already_paid', true,
      'order_id', v_order.id,
      'subscription_id', v_existing_subscription.id,
      'ends_at', v_existing_subscription.ends_at
    );
  end if;

  if v_order.status not in ('created','pending') then
    raise exception 'Payment order is not payable';
  end if;

  if v_order.expires_at < now() then
    update public.payment_orders set status = 'expired' where id = v_order.id;
    raise exception 'Payment order has expired';
  end if;

  if exists (
    select 1 from public.payment_orders
    where provider = v_order.provider
      and provider_transaction_id = p_provider_transaction_id
      and id <> v_order.id
  ) then
    raise exception 'Provider transaction already used';
  end if;

  select max(ends_at) into v_last_end
  from public.payment_subscriptions
  where subscriber_type = v_order.subscriber_type
    and subscriber_id is not distinct from v_order.subscriber_id;

  v_starts_at := greatest(now(), coalesce(v_last_end, now()));
  v_ends_at := v_starts_at + make_interval(months => v_order.duration_months);

  update public.payment_orders
  set status = 'paid',
      provider_transaction_id = trim(p_provider_transaction_id),
      provider_reference = coalesce(nullif(trim(p_provider_reference),''), provider_reference),
      paid_at = now(),
      failure_reason = null
  where id = v_order.id;

  insert into public.payment_subscriptions (
    subscriber_type, subscriber_id, plan_code, payment_order_id,
    amount_tzs, duration_months, starts_at, ends_at
  ) values (
    v_order.subscriber_type, v_order.subscriber_id, v_order.plan_code, v_order.id,
    v_order.amount_tzs, v_order.duration_months, v_starts_at, v_ends_at
  ) returning id into v_subscription_id;

  return jsonb_build_object(
    'ok', true,
    'already_paid', false,
    'order_id', v_order.id,
    'subscription_id', v_subscription_id,
    'starts_at', v_starts_at,
    'ends_at', v_ends_at
  );
end;
$$;

revoke all on function public.complete_mwiseco_payment(uuid,text,text) from public, anon, authenticated;
grant execute on function public.complete_mwiseco_payment(uuid,text,text) to service_role;
