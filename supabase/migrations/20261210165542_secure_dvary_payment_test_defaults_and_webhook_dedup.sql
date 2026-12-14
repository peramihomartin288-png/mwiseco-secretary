
alter table public.payment_orders
  alter column payment_mode set default 'test';

create unique index if not exists payment_webhook_events_provider_event_id_uidx
  on public.payment_webhook_events (provider, event_id);

revoke all on function public.complete_mwiseco_payment(uuid, text, text) from public;
revoke all on function public.complete_mwiseco_payment(uuid, text, text) from anon, authenticated;
grant execute on function public.complete_mwiseco_payment(uuid, text, text) to service_role;
