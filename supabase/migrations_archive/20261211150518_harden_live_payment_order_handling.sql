-- Harden Dvary LIVE payment order creation and late webhook settlement.
create unique index if not exists payment_orders_one_open_order_per_subscriber
on public.payment_orders (
  subscriber_type,
  (coalesce(subscriber_id, '00000000-0000-0000-0000-000000000000'::uuid))
)
where status in ('created','pending');

create or replace function public.complete_mwiseco_payment(
 p_order_id uuid,
 p_provider_transaction_id text,
 p_provider_reference text default null
) returns jsonb
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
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
 select * into v_order from public.payment_orders where id = p_order_id for update;
 if not found then raise exception 'Payment order not found'; end if;
 if v_order.status = 'paid' then
  select * into v_existing_subscription from public.payment_subscriptions where payment_order_id = v_order.id limit 1;
  return jsonb_build_object('ok', true, 'already_paid', true, 'order_id', v_order.id, 'subscription_id', v_existing_subscription.id, 'ends_at', v_existing_subscription.ends_at);
 end if;
 -- Authenticated provider confirmation is authoritative even if a local expiry/failure event arrived late.
 if v_order.status not in ('created','pending','expired','cancelled','failed') then
  raise exception 'Payment order is not payable';
 end if;
 if exists (
  select 1 from public.payment_orders
  where provider = v_order.provider and provider_transaction_id = p_provider_transaction_id and id <> v_order.id
 ) then
  raise exception 'Provider transaction already used';
 end if;
 select max(ends_at) into v_last_end
 from public.payment_subscriptions
 where subscriber_type = v_order.subscriber_type and subscriber_id is not distinct from v_order.subscriber_id;
 v_starts_at := greatest(now(), coalesce(v_last_end, now()));
 v_ends_at := v_starts_at + make_interval(months => v_order.duration_months);
 update public.payment_orders
 set status = 'paid', provider_transaction_id = trim(p_provider_transaction_id),
     provider_reference = coalesce(nullif(trim(p_provider_reference),''), provider_reference),
     paid_at = now(), failure_reason = null
 where id = v_order.id;
 insert into public.payment_subscriptions (
  subscriber_type, subscriber_id, plan_code, payment_order_id,
  amount_tzs, duration_months, starts_at, ends_at
 ) values (
  v_order.subscriber_type, v_order.subscriber_id, v_order.plan_code, v_order.id,
  v_order.amount_tzs, v_order.duration_months, v_starts_at, v_ends_at
 ) returning id into v_subscription_id;
 return jsonb_build_object('ok', true, 'already_paid', false, 'order_id', v_order.id,
  'subscription_id', v_subscription_id, 'starts_at', v_starts_at, 'ends_at', v_ends_at);
end;
$function$;

drop function if exists public.run_mwiseco_mock_payment_tests();
drop index if exists public.payment_webhook_events_provider_event_id_uidx;
