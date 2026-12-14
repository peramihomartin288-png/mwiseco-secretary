
alter table public.payment_orders
  drop constraint payment_orders_provider_check,
  add constraint payment_orders_provider_check
    check (provider = any (array['azampay','dvary','manual']::text[]));

alter table public.payment_orders
  drop constraint payment_orders_payment_mode_check,
  add constraint payment_orders_payment_mode_check
    check (payment_mode = any (array['live','test','manual']::text[]));
