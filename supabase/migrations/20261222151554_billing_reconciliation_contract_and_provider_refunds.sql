-- Reconcile the installed billing contract and make provider refunds durable.
-- This is additive: it preserves existing billing rows, orders and payment references.

CREATE OR REPLACE FUNCTION public.replace_failed_razorpay_billing_order(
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
  v_attempt_id uuid;
BEGIN
  IF p_order_id IS NULL
    OR p_expected_razorpay_order_id IS NULL
    OR p_expected_razorpay_order_id !~ '^order_[A-Za-z0-9]{8,40}$'
    OR p_provider_order_status IS NULL
    OR p_provider_order_status NOT IN ('created','attempted')
    OR p_provider_attempts IS NULL
    OR p_provider_attempts < 0
    OR p_all_attempts_failed IS DISTINCT FROM true
    OR (p_provider_order_status='created' AND p_provider_attempts<>0)
    OR (p_provider_order_status='attempted' AND p_provider_attempts=0) THEN
    RAISE EXCEPTION 'Provider checkout is not confirmed safe to replace' USING ERRCODE='22023';
  END IF;

  PERFORM 1
  FROM public.billing_orders b
  WHERE b.id=p_order_id
    AND b.status='pending'
    AND b.razorpay_order_id=p_expected_razorpay_order_id
  FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;

  UPDATE public.billing_payment_attempts
  SET provider_status='failed',
      provider_attempt_count=p_provider_attempts,
      updated_at=pg_catalog.now()
  WHERE billing_order_id=p_order_id
    AND razorpay_order_id=p_expected_razorpay_order_id
  RETURNING id INTO v_attempt_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Provider payment attempt history is unavailable' USING ERRCODE='P0002';
  END IF;

  UPDATE public.billing_orders
  SET razorpay_order_id=NULL,
      expires_at=pg_catalog.now()+interval '20 minutes',
      checkout_claimed_until=NULL,
      updated_at=pg_catalog.now()
  WHERE id=p_order_id
  RETURNING expires_at INTO v_expires_at;
  RETURN v_expires_at;
END;
$function$;

REVOKE ALL ON FUNCTION public.replace_failed_razorpay_billing_order(uuid,text,text,integer,boolean)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.replace_failed_razorpay_billing_order(uuid,text,text,integer,boolean)
  TO service_role;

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
    AND pg_catalog.to_regclass('public.site_publish_entitlements') IS NOT NULL
    AND pg_catalog.to_regclass('public.customer_plan_offers') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.create_billing_order(uuid,integer,uuid)') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.claim_billing_order_checkout(uuid)') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.attach_razorpay_order(uuid,text)') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.fail_billing_order(uuid,text)') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.replace_failed_razorpay_billing_order(uuid,text,text,integer,boolean)') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.complete_billing_order(text,text,bigint,text)') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.request_billing_refund(uuid,text)') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.review_billing_refund(uuid,text,text,uuid)') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.complete_billing_refund(uuid,text,bigint,uuid)') IS NOT NULL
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
      WHERE table_schema='public' AND table_name='customer_plan_offers' AND column_name='reserved_count'
    )
    AND EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name='customer_plan_offers' AND column_name='redeemed_count'
    );
$function$;

REVOKE ALL ON FUNCTION public.billing_commercial_schema_status() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.billing_commercial_schema_status() TO service_role;

CREATE TABLE IF NOT EXISTS public.billing_provider_refund_events (
  refund_id text PRIMARY KEY,
  payment_id text NOT NULL,
  billing_order_id uuid NOT NULL REFERENCES public.billing_orders(id) ON DELETE RESTRICT,
  amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  currency text NOT NULL CHECK (currency='INR'),
  disposition text NOT NULL CHECK (disposition IN ('reconciled','manual_review_required')),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT billing_provider_refund_events_refund_ref_check
    CHECK (refund_id ~ '^rfnd_[A-Za-z0-9]{8,40}$'),
  CONSTRAINT billing_provider_refund_events_payment_ref_check
    CHECK (payment_id ~ '^pay_[A-Za-z0-9]{8,40}$')
);
CREATE INDEX IF NOT EXISTS billing_provider_refund_events_payment_idx
  ON public.billing_provider_refund_events(payment_id,created_at DESC);
ALTER TABLE public.billing_provider_refund_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_provider_refund_events FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON public.billing_provider_refund_events TO service_role;

CREATE OR REPLACE FUNCTION public.rebuild_site_publish_entitlement_schedule_after_refund()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=''
AS $function$
DECLARE
  v_cursor timestamptz;
  v_entitlement record;
  v_duration interval;
BEGIN
  IF OLD.status IS DISTINCT FROM 'paid' OR NEW.status IS DISTINCT FROM 'refunded' THEN
    RETURN NEW;
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('site-publishing-renewal:'||NEW.site_id::text,0)
  );

  SELECT GREATEST(
    pg_catalog.now(),
    COALESCE(
      pg_catalog.max(e.expires_at) FILTER (
        WHERE e.starts_at<=pg_catalog.now()
          AND e.expires_at>pg_catalog.now()
          AND e.payment_reference IS DISTINCT FROM NEW.razorpay_payment_id
      ),
      pg_catalog.now()
    )
  )
  INTO v_cursor
  FROM public.site_publish_entitlements e
  WHERE e.site_id=NEW.site_id AND e.owner_id=NEW.owner_id;

  FOR v_entitlement IN
    SELECT e.id,e.starts_at,e.expires_at,e.plan_duration_days
    FROM public.site_publish_entitlements e
    JOIN public.billing_orders b
      ON b.razorpay_payment_id=e.payment_reference
    WHERE e.site_id=NEW.site_id
      AND e.owner_id=NEW.owner_id
      AND e.payment_reference IS NOT NULL
      AND e.payment_reference IS DISTINCT FROM NEW.razorpay_payment_id
      AND e.starts_at>pg_catalog.now()
      AND b.status='paid'
    ORDER BY e.starts_at,e.created_at,e.id
    FOR UPDATE OF e
  LOOP
    v_duration:=COALESCE(
      v_entitlement.plan_duration_days*interval '1 day',
      v_entitlement.expires_at-v_entitlement.starts_at
    );
    IF v_duration IS NULL OR v_duration<=interval '0' THEN
      CONTINUE;
    END IF;
    UPDATE public.site_publish_entitlements
    SET starts_at=v_cursor,expires_at=v_cursor+v_duration
    WHERE id=v_entitlement.id;
    v_cursor:=v_cursor+v_duration;
  END LOOP;

  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.rebuild_site_publish_entitlement_schedule_after_refund()
  FROM PUBLIC,anon,authenticated,service_role;

DROP TRIGGER IF EXISTS billing_orders_rebuild_entitlements_after_refund ON public.billing_orders;
CREATE TRIGGER billing_orders_rebuild_entitlements_after_refund
AFTER UPDATE OF status ON public.billing_orders
FOR EACH ROW
WHEN (OLD.status='paid' AND NEW.status='refunded')
EXECUTE FUNCTION public.rebuild_site_publish_entitlement_schedule_after_refund();

CREATE OR REPLACE FUNCTION public.record_provider_refund_event(
  p_refund_id text,
  p_payment_id text,
  p_amount_paise bigint,
  p_currency text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=''
AS $function$
DECLARE
  v_order public.billing_orders%ROWTYPE;
  v_existing public.billing_provider_refund_events%ROWTYPE;
  v_disposition text:='manual_review_required';
BEGIN
  IF p_refund_id IS NULL OR p_refund_id !~ '^rfnd_[A-Za-z0-9]{8,40}$'
    OR p_payment_id IS NULL OR p_payment_id !~ '^pay_[A-Za-z0-9]{8,40}$'
    OR p_amount_paise IS NULL OR p_amount_paise<1
    OR p_currency IS DISTINCT FROM 'INR' THEN
    RAISE EXCEPTION 'Invalid provider refund event' USING ERRCODE='22023';
  END IF;

  SELECT e.* INTO v_existing
  FROM public.billing_provider_refund_events e
  WHERE e.refund_id=p_refund_id
  FOR UPDATE;
  IF FOUND THEN
    IF v_existing.payment_id IS DISTINCT FROM p_payment_id
      OR v_existing.amount_paise IS DISTINCT FROM p_amount_paise
      OR v_existing.currency IS DISTINCT FROM p_currency THEN
      RAISE EXCEPTION 'Provider refund reference conflicts with an earlier event' USING ERRCODE='22023';
    END IF;
    RETURN v_existing.disposition;
  END IF;

  SELECT b.* INTO v_order
  FROM public.billing_orders b
  WHERE b.razorpay_payment_id=p_payment_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Refund payment is not recognised' USING ERRCODE='P0002';
  END IF;

  IF p_amount_paise=v_order.amount_due_inr::bigint*100
    AND v_order.status IN ('paid','refunded') THEN
    IF v_order.status='paid' THEN
      UPDATE public.billing_orders
      SET status='refunded',updated_at=pg_catalog.now()
      WHERE id=v_order.id;
    END IF;
    DELETE FROM public.site_publish_entitlements
    WHERE payment_reference=p_payment_id
      AND owner_id=v_order.owner_id
      AND starts_at>=pg_catalog.now();
    UPDATE public.site_publish_entitlements
    SET expires_at=pg_catalog.now()
    WHERE payment_reference=p_payment_id
      AND owner_id=v_order.owner_id
      AND starts_at<pg_catalog.now()
      AND expires_at>pg_catalog.now();
    v_disposition:='reconciled';
  END IF;

  INSERT INTO public.billing_provider_refund_events(
    refund_id,payment_id,billing_order_id,amount_paise,currency,disposition
  ) VALUES(
    p_refund_id,p_payment_id,v_order.id,p_amount_paise,p_currency,v_disposition
  );
  RETURN v_disposition;
END;
$function$;
REVOKE ALL ON FUNCTION public.record_provider_refund_event(text,text,bigint,text)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_provider_refund_event(text,text,bigint,text)
  TO service_role;
