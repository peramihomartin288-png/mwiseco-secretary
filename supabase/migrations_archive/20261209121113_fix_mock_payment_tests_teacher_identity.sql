-- Safe Mock Sandbox coverage for Mwiseco subscription payments.
-- The function creates temporary payment orders, validates subscription activation,
-- duplicate-callback idempotency and expiry, then removes all test records.
-- It never calls AzamPay and is executable only by the server-side service_role.

CREATE OR REPLACE FUNCTION public.run_mwiseco_mock_payment_tests()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_expected record;
  v_plan public.payment_plans%rowtype;
  v_order_id uuid;
  v_external_id text;
  v_transaction_id text;
  v_teacher_profile_id uuid;
  v_subscriber_id uuid;
  v_first jsonb;
  v_repeat jsonb;
  v_expired jsonb;
  v_order_status text;
  v_subscription_count integer;
  v_starts_at timestamptz;
  v_ends_at timestamptz;
  v_results jsonb := '[]'::jsonb;
  v_total integer;
BEGIN
  SELECT id INTO v_teacher_profile_id
  FROM public.profiles
  WHERE lower(coalesce(role, '')) = 'mwalimu'
  ORDER BY created_at
  LIMIT 1;

  IF v_teacher_profile_id IS NULL THEN
    RAISE EXCEPTION 'Mock test requires at least one teacher profile';
  END IF;

  SELECT count(*) INTO v_total
  FROM public.payment_plans
  WHERE code IN ('teacher_terminal','teacher_annual','secretary_terminal','secretary_annual')
    AND is_active = true;

  IF v_total <> 4 THEN
    RAISE EXCEPTION 'Mock test requires all four active payment plans; found %', v_total;
  END IF;

  FOR v_expected IN
    SELECT * FROM (VALUES
      ('teacher_terminal'::text, 'teacher'::text, 1500, 6),
      ('teacher_annual'::text, 'teacher'::text, 2000, 12),
      ('secretary_terminal'::text, 'secretary'::text, 5000, 6),
      ('secretary_annual'::text, 'secretary'::text, 8000, 12)
    ) AS expected(code, subscriber_type, amount_tzs, duration_months)
  LOOP
    SELECT * INTO v_plan
    FROM public.payment_plans
    WHERE code = v_expected.code
      AND is_active = true;

    IF NOT FOUND
      OR v_plan.subscriber_type <> v_expected.subscriber_type
      OR v_plan.amount_tzs <> v_expected.amount_tzs
      OR v_plan.duration_months <> v_expected.duration_months THEN
      RAISE EXCEPTION 'Payment plan validation failed for %', v_expected.code;
    END IF;

    v_subscriber_id := CASE
      WHEN v_plan.subscriber_type = 'teacher' THEN v_teacher_profile_id
      ELSE NULL
    END;
    v_external_id := 'MWI-MOCK-' || replace(gen_random_uuid()::text, '-', '');

    INSERT INTO public.payment_orders (
      subscriber_type, subscriber_id, created_from_app, plan_code,
      amount_tzs, duration_months, currency, provider, provider_external_id,
      status, expires_at
    ) VALUES (
      v_plan.subscriber_type, v_subscriber_id, v_plan.subscriber_type, v_plan.code,
      v_plan.amount_tzs, v_plan.duration_months, 'TZS', 'azampay', v_external_id,
      'created', now() + interval '30 minutes'
    )
    RETURNING id INTO v_order_id;

    v_transaction_id := 'MWISECO-MOCK-' || replace(gen_random_uuid()::text, '-', '');
    v_first := public.complete_mwiseco_payment(v_order_id, v_transaction_id, 'MOCK-REFERENCE');

    IF v_first->>'ok' <> 'true' OR v_first->>'already_paid' <> 'false' THEN
      RAISE EXCEPTION 'Payment activation test failed for %: %', v_expected.code, v_first;
    END IF;

    SELECT status INTO v_order_status
    FROM public.payment_orders
    WHERE id = v_order_id;

    SELECT count(*), min(starts_at), min(ends_at)
      INTO v_subscription_count, v_starts_at, v_ends_at
    FROM public.payment_subscriptions
    WHERE payment_order_id = v_order_id;

    IF v_order_status <> 'paid'
      OR v_subscription_count <> 1
      OR v_ends_at <> v_starts_at + make_interval(months => v_expected.duration_months) THEN
      RAISE EXCEPTION 'Subscription duration/status test failed for %', v_expected.code;
    END IF;

    v_repeat := public.complete_mwiseco_payment(v_order_id, v_transaction_id, 'MOCK-REFERENCE');

    IF v_repeat->>'already_paid' <> 'true' THEN
      RAISE EXCEPTION 'Idempotency test failed for %: %', v_expected.code, v_repeat;
    END IF;

    SELECT count(*) INTO v_subscription_count
    FROM public.payment_subscriptions
    WHERE payment_order_id = v_order_id;

    IF v_subscription_count <> 1 THEN
      RAISE EXCEPTION 'Duplicate subscription detected for %', v_expected.code;
    END IF;

    v_results := v_results || jsonb_build_array(jsonb_build_object(
      'plan', v_expected.code,
      'amount_tzs', v_expected.amount_tzs,
      'duration_months', v_expected.duration_months,
      'activation', 'passed',
      'idempotency', 'passed',
      'subscription_records_after_confirmation', v_subscription_count
    ));

    DELETE FROM public.payment_subscriptions WHERE payment_order_id = v_order_id;
    DELETE FROM public.payment_orders WHERE id = v_order_id;
  END LOOP;

  v_external_id := 'MWI-MOCK-EXPIRED-' || replace(gen_random_uuid()::text, '-', '');
  INSERT INTO public.payment_orders (
    subscriber_type, subscriber_id, created_from_app, plan_code,
    amount_tzs, duration_months, currency, provider, provider_external_id,
    status, expires_at
  ) VALUES (
    'teacher', v_teacher_profile_id, 'teacher', 'teacher_terminal',
    1500, 6, 'TZS', 'azampay', v_external_id, 'created',
    now() - interval '1 minute'
  )
  RETURNING id INTO v_order_id;

  v_expired := public.complete_mwiseco_payment(
    v_order_id,
    'MWISECO-MOCK-EXPIRED-' || replace(gen_random_uuid()::text, '-', ''),
    NULL
  );

  SELECT status INTO v_order_status
  FROM public.payment_orders
  WHERE id = v_order_id;

  IF v_expired->>'ok' <> 'false'
    OR v_expired->>'reason' <> 'expired'
    OR v_order_status <> 'expired' THEN
    RAISE EXCEPTION 'Expired-order test failed: %, status %', v_expired, v_order_status;
  END IF;

  DELETE FROM public.payment_orders WHERE id = v_order_id;

  RETURN jsonb_build_object(
    'ok', true,
    'mode', 'mock_only',
    'real_azampay_calls', 0,
    'persistent_test_orders', 0,
    'persistent_test_subscriptions', 0,
    'test_count', 9,
    'plan_results', v_results,
    'expired_order', 'passed',
    'note', 'All test orders and subscriptions were removed before returning.'
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.run_mwiseco_mock_payment_tests() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.run_mwiseco_mock_payment_tests() TO service_role;
