-- Safe retries extend the local checkout window but preserve the same provider order ID.
CREATE OR REPLACE FUNCTION public.extend_billing_checkout_expiry(
  p_order_id uuid,
  p_expected_razorpay_order_id text,
  p_provider_order_status text,
  p_provider_attempts integer,
  p_all_attempts_failed boolean
)
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=''
AS $function$
DECLARE
  v_expires_at timestamptz;
BEGIN
  IF p_order_id IS NULL
    OR p_expected_razorpay_order_id IS NULL
    OR p_expected_razorpay_order_id !~ '^order_[A-Za-z0-9]{8,40}$'
    OR p_provider_order_status IS NULL
    OR p_provider_order_status NOT IN ('created','attempted')
    OR p_provider_attempts IS NULL
    OR p_provider_attempts<0
    OR p_all_attempts_failed IS DISTINCT FROM true
    OR (p_provider_order_status='created' AND p_provider_attempts<>0)
    OR (p_provider_order_status='attempted' AND p_provider_attempts=0) THEN
    RAISE EXCEPTION 'Provider checkout is not confirmed safe to retry' USING ERRCODE='22023';
  END IF;

  PERFORM 1
  FROM public.billing_orders b
  WHERE b.id=p_order_id
    AND b.status='pending'
    AND b.razorpay_order_id=p_expected_razorpay_order_id
  FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;

  UPDATE public.billing_payment_attempts
  SET provider_status=p_provider_order_status,
      provider_attempt_count=p_provider_attempts,
      updated_at=pg_catalog.now()
  WHERE billing_order_id=p_order_id
    AND razorpay_order_id=p_expected_razorpay_order_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Provider payment attempt history is unavailable' USING ERRCODE='P0002';
  END IF;

  UPDATE public.billing_orders
  SET expires_at=pg_catalog.now()+interval '20 minutes',
      checkout_claimed_until=NULL,
      updated_at=pg_catalog.now()
  WHERE id=p_order_id
  RETURNING expires_at INTO v_expires_at;
  RETURN v_expires_at;
END;
$function$;

REVOKE ALL ON FUNCTION public.extend_billing_checkout_expiry(uuid,text,text,integer,boolean)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.extend_billing_checkout_expiry(uuid,text,text,integer,boolean)
  TO service_role;
REVOKE ALL ON FUNCTION public.replace_failed_razorpay_billing_order(uuid,text,text,integer,boolean)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.billing_commercial_schema_status()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path=''
AS $function$
  SELECT
    pg_catalog.to_regclass('public.billing_orders') IS NOT NULL
    AND pg_catalog.to_regclass('public.billing_payment_attempts') IS NOT NULL
    AND pg_catalog.to_regclass('public.billing_payment_captures') IS NOT NULL
    AND pg_catalog.to_regclass('public.billing_refund_requests') IS NOT NULL
    AND pg_catalog.to_regclass('public.billing_provider_refund_events') IS NOT NULL
    AND pg_catalog.to_regclass('public.site_publish_entitlements') IS NOT NULL
    AND pg_catalog.to_regclass('public.customer_plan_offers') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.create_billing_order(uuid,integer,uuid)') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.claim_billing_order_checkout(uuid)') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.attach_razorpay_order(uuid,text)') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.fail_billing_order(uuid,text)') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.extend_billing_checkout_expiry(uuid,text,text,integer,boolean)') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.complete_billing_order(text,text,bigint,text)') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.request_billing_refund(uuid,text,text)') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.review_billing_refund(uuid,text,text,uuid)') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.complete_billing_refund(uuid,text,bigint,uuid)') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.record_provider_refund_event(text,text,bigint,text)') IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name='billing_orders' AND column_name='offer_reserved'
    )
    AND EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name='billing_orders' AND column_name='checkout_claimed_until'
    )
    AND EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name='billing_payment_attempts' AND column_name='captured_payment_id'
    )
    AND EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name='billing_payment_captures' AND column_name='disposition'
    )
    AND EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name='billing_refund_requests' AND column_name='mobile_number'
    )
    AND EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name='billing_refund_requests' AND column_name='refund_window_eligible'
    )
    AND EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name='customer_plan_offers' AND column_name='reserved_count'
    )
    AND EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name='customer_plan_offers' AND column_name='redeemed_count'
    )
    AND EXISTS (
      SELECT 1 FROM pg_catalog.pg_trigger
      WHERE tgrelid='public.billing_orders'::regclass
        AND tgname='billing_orders_rebuild_entitlements_after_refund'
        AND NOT tgisinternal
    )
    AND pg_catalog.has_table_privilege('anon','public.billing_provider_refund_events','SELECT') IS FALSE
    AND pg_catalog.has_table_privilege('authenticated','public.billing_provider_refund_events','SELECT') IS FALSE
    AND pg_catalog.has_function_privilege('anon','public.record_provider_refund_event(text,text,bigint,text)','EXECUTE') IS FALSE
    AND pg_catalog.has_function_privilege('service_role','public.record_provider_refund_event(text,text,bigint,text)','EXECUTE');
$function$;
REVOKE ALL ON FUNCTION public.billing_commercial_schema_status() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.billing_commercial_schema_status() TO service_role;
