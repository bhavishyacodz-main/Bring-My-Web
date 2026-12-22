-- Durable provider-order history and duplicate-capture protection.
-- A billing order may rotate to a new Razorpay order only after provider reconciliation.
-- Every provider order remains linked to the original commercial order permanently.

CREATE TABLE public.billing_payment_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  billing_order_id uuid NOT NULL REFERENCES public.billing_orders(id) ON DELETE RESTRICT,
  razorpay_order_id text NOT NULL UNIQUE,
  amount_inr integer NOT NULL CHECK (amount_inr > 0),
  currency text NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  provider_status text NOT NULL DEFAULT 'unknown'
    CHECK (provider_status IN ('unknown','created','attempted','failed','expired','paid','duplicate_capture')),
  provider_attempt_count integer NOT NULL DEFAULT 0 CHECK (provider_attempt_count >= 0),
  captured_payment_id text,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT billing_payment_attempts_order_ref_check
    CHECK (razorpay_order_id ~ '^order_[A-Za-z0-9]{8,40}$'),
  CONSTRAINT billing_payment_attempts_capture_ref_check
    CHECK (captured_payment_id IS NULL OR captured_payment_id ~ '^pay_[A-Za-z0-9]{8,40}$')
);
CREATE INDEX billing_payment_attempts_order_idx
  ON public.billing_payment_attempts(billing_order_id, created_at);

CREATE TABLE public.billing_payment_captures (
  payment_id text PRIMARY KEY,
  attempt_id uuid NOT NULL REFERENCES public.billing_payment_attempts(id) ON DELETE RESTRICT,
  billing_order_id uuid NOT NULL REFERENCES public.billing_orders(id) ON DELETE RESTRICT,
  amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  currency text NOT NULL CHECK (currency = 'INR'),
  disposition text NOT NULL
    CHECK (disposition IN ('fulfilled','duplicate_capture','refund_review_required')),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT billing_payment_captures_payment_ref_check
    CHECK (payment_id ~ '^pay_[A-Za-z0-9]{8,40}$')
);
CREATE INDEX billing_payment_captures_order_idx
  ON public.billing_payment_captures(billing_order_id, created_at);
CREATE UNIQUE INDEX billing_payment_captures_one_fulfilment_per_order_idx
  ON public.billing_payment_captures(billing_order_id)
  WHERE disposition = 'fulfilled';

ALTER TABLE public.billing_payment_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_payment_captures ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_payment_attempts, public.billing_payment_captures
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON public.billing_payment_attempts, public.billing_payment_captures
  TO service_role;

-- Backfill every provider order still attached to a billing row, including paid orders.
INSERT INTO public.billing_payment_attempts(
  billing_order_id, razorpay_order_id, amount_inr, currency, provider_status,
  captured_payment_id, created_at, updated_at
)
SELECT b.id, b.razorpay_order_id, b.amount_due_inr, b.currency,
  CASE WHEN b.status IN ('paid','refunded') THEN 'paid' ELSE 'unknown' END,
  b.razorpay_payment_id, b.created_at, b.updated_at
FROM public.billing_orders b
WHERE b.razorpay_order_id IS NOT NULL
ON CONFLICT (razorpay_order_id) DO NOTHING;

-- Preserve a known successful payment as the one fulfilment record.
INSERT INTO public.billing_payment_captures(
  payment_id, attempt_id, billing_order_id, amount_paise, currency, disposition, created_at
)
SELECT b.razorpay_payment_id, a.id, b.id, b.amount_due_inr::bigint * 100,
  b.currency, 'fulfilled', COALESCE(b.paid_at, b.updated_at)
FROM public.billing_orders b
JOIN public.billing_payment_attempts a
  ON a.billing_order_id = b.id AND a.razorpay_order_id = b.razorpay_order_id
WHERE b.razorpay_payment_id IS NOT NULL
  AND b.status IN ('paid','refunded')
ON CONFLICT (payment_id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.attach_razorpay_order(p_order_id uuid, p_razorpay_order_id text)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE
  v_order public.billing_orders%ROWTYPE;
  v_attempt public.billing_payment_attempts%ROWTYPE;
BEGIN
  IF p_order_id IS NULL OR p_razorpay_order_id IS NULL
    OR p_razorpay_order_id !~ '^order_[A-Za-z0-9]{8,40}$' THEN
    RAISE EXCEPTION 'Invalid payment order reference' USING ERRCODE='22023';
  END IF;
  SELECT b.* INTO v_order FROM public.billing_orders b WHERE b.id=p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Billing order is unavailable' USING ERRCODE='P0002'; END IF;
  IF v_order.status <> 'pending' THEN
    RAISE EXCEPTION 'Billing order is no longer payable' USING ERRCODE='55000';
  END IF;
  SELECT a.* INTO v_attempt FROM public.billing_payment_attempts a
  WHERE a.razorpay_order_id=p_razorpay_order_id FOR UPDATE;
  IF FOUND THEN
    IF v_attempt.billing_order_id IS DISTINCT FROM p_order_id
      OR v_attempt.amount_inr IS DISTINCT FROM v_order.amount_due_inr THEN
      RAISE EXCEPTION 'Provider order is already attached to another billing order' USING ERRCODE='22023';
    END IF;
  ELSE
    INSERT INTO public.billing_payment_attempts(
      billing_order_id, razorpay_order_id, amount_inr, currency, provider_status
    ) VALUES (
      p_order_id, p_razorpay_order_id, v_order.amount_due_inr, v_order.currency, 'created'
    );
  END IF;
  IF v_order.razorpay_order_id IS NOT NULL
    AND v_order.razorpay_order_id IS DISTINCT FROM p_razorpay_order_id THEN
    RAISE EXCEPTION 'Billing order already has a different active payment reference' USING ERRCODE='22023';
  END IF;
  UPDATE public.billing_orders
  SET razorpay_order_id=p_razorpay_order_id, checkout_claimed_until=NULL, updated_at=pg_catalog.now()
  WHERE id=p_order_id;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.attach_razorpay_order(uuid,text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.attach_razorpay_order(uuid,text) TO service_role;

CREATE OR REPLACE FUNCTION public.expire_unpaid_billing_order(
  p_order_id uuid, p_provider_order_status text, p_no_captured_payment boolean
)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE
  v_offer_id uuid;
  v_provider_order_id text;
  v_attempt_id uuid;
BEGIN
  IF p_order_id IS NULL OR p_provider_order_status IS DISTINCT FROM 'expired'
    OR p_no_captured_payment IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Provider expiry was not confirmed' USING ERRCODE='22023';
  END IF;
  SELECT b.razorpay_order_id INTO v_provider_order_id
  FROM public.billing_orders b
  WHERE b.id=p_order_id AND b.status='pending' AND b.expires_at<=pg_catalog.now()
  FOR UPDATE;
  IF NOT FOUND OR v_provider_order_id IS NULL THEN RETURN false; END IF;
  UPDATE public.billing_payment_attempts
  SET provider_status='expired', updated_at=pg_catalog.now()
  WHERE billing_order_id=p_order_id AND razorpay_order_id=v_provider_order_id
  RETURNING id INTO v_attempt_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Provider payment attempt history is unavailable' USING ERRCODE='P0002';
  END IF;
  UPDATE public.billing_orders
  SET status='cancelled', failure_code='PROVIDER_ORDER_EXPIRED_NO_CAPTURE',
      checkout_claimed_until=NULL, updated_at=pg_catalog.now()
  WHERE id=p_order_id AND status='pending'
  RETURNING offer_id INTO v_offer_id;
  IF NOT FOUND THEN RETURN false; END IF;
  IF v_offer_id IS NOT NULL THEN
    UPDATE public.customer_plan_offers
    SET reserved_count=GREATEST(0,reserved_count-1)
    WHERE id=v_offer_id;
  END IF;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.expire_unpaid_billing_order(uuid,text,boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_unpaid_billing_order(uuid,text,boolean) TO service_role;

CREATE OR REPLACE FUNCTION public.replace_failed_razorpay_billing_order(
  p_order_id uuid, p_expected_razorpay_order_id text, p_provider_order_status text,
  p_provider_attempts integer, p_all_attempts_failed boolean
)
RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE
  v_expires_at timestamptz;
  v_attempt_id uuid;
BEGIN
  IF p_order_id IS NULL OR p_expected_razorpay_order_id IS NULL
    OR p_expected_razorpay_order_id !~ '^order_[A-Za-z0-9]{8,40}$'
    OR p_provider_order_status IS NULL OR p_provider_order_status NOT IN ('created','attempted')
    OR p_provider_attempts IS NULL OR p_provider_attempts < 0
    OR p_all_attempts_failed IS DISTINCT FROM true
    OR (p_provider_order_status='created' AND p_provider_attempts<>0)
    OR (p_provider_order_status='attempted' AND p_provider_attempts=0) THEN
    RAISE EXCEPTION 'Provider checkout is not confirmed safe to replace' USING ERRCODE='22023';
  END IF;
  PERFORM 1 FROM public.billing_orders b
  WHERE b.id=p_order_id AND b.status='pending' AND b.expires_at<=pg_catalog.now()
    AND b.razorpay_order_id=p_expected_razorpay_order_id
  FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  UPDATE public.billing_payment_attempts
  SET provider_status='failed', provider_attempt_count=p_provider_attempts,
      updated_at=pg_catalog.now()
  WHERE billing_order_id=p_order_id AND razorpay_order_id=p_expected_razorpay_order_id
  RETURNING id INTO v_attempt_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Provider payment attempt history is unavailable' USING ERRCODE='P0002';
  END IF;
  UPDATE public.billing_orders
  SET razorpay_order_id=NULL, expires_at=pg_catalog.now()+interval '20 minutes',
      checkout_claimed_until=NULL, updated_at=pg_catalog.now()
  WHERE id=p_order_id
  RETURNING expires_at INTO v_expires_at;
  RETURN v_expires_at;
END;
$$;
REVOKE ALL ON FUNCTION public.replace_failed_razorpay_billing_order(uuid,text,text,integer,boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.replace_failed_razorpay_billing_order(uuid,text,text,integer,boolean)
  TO service_role;

DROP FUNCTION public.complete_billing_order(text,text,bigint,text);
CREATE FUNCTION public.complete_billing_order(
  p_razorpay_order_id text, p_razorpay_payment_id text, p_amount_paise bigint, p_currency text
)
RETURNS TABLE(
  order_id uuid, site_id uuid, template_id text, duration_days integer,
  paid_amount_inr integer, paid_at timestamptz, disposition text
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE
  v_attempt public.billing_payment_attempts%ROWTYPE;
  v_order public.billing_orders%ROWTYPE;
  v_capture public.billing_payment_captures%ROWTYPE;
  v_starts_at timestamptz;
  v_expires_at timestamptz;
  v_disposition text;
BEGIN
  IF p_razorpay_order_id IS NULL OR p_razorpay_order_id !~ '^order_[A-Za-z0-9]{8,40}$'
    OR p_razorpay_payment_id IS NULL OR p_razorpay_payment_id !~ '^pay_[A-Za-z0-9]{8,40}$'
    OR p_amount_paise IS NULL OR p_amount_paise<1 OR p_currency IS DISTINCT FROM 'INR' THEN
    RAISE EXCEPTION 'Invalid captured payment details' USING ERRCODE='22023';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('razorpay-order:'||p_razorpay_order_id,0)
  );
  -- Lock in the same order used by checkout rotation: billing order, then attempt.
  -- This avoids a deadlock between a delayed capture and a concurrent retry.
  SELECT a.* INTO v_attempt FROM public.billing_payment_attempts a
  WHERE a.razorpay_order_id=p_razorpay_order_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Provider payment attempt is unavailable' USING ERRCODE='P0002'; END IF;
  SELECT b.* INTO v_order FROM public.billing_orders b
  WHERE b.id=v_attempt.billing_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Billing order is unavailable' USING ERRCODE='P0002'; END IF;
  SELECT a.* INTO v_attempt FROM public.billing_payment_attempts a
  WHERE a.id=v_attempt.id FOR UPDATE;
  IF NOT FOUND OR v_order.amount_due_inr IS DISTINCT FROM v_attempt.amount_inr
    OR v_order.currency IS DISTINCT FROM v_attempt.currency
    OR v_attempt.amount_inr::bigint*100 IS DISTINCT FROM p_amount_paise
    OR v_attempt.currency IS DISTINCT FROM p_currency THEN
    RAISE EXCEPTION 'Captured payment does not match its provider attempt or billing order' USING ERRCODE='22023';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('site-publishing-renewal:'||v_order.site_id::text,0)
  );

  SELECT c.* INTO v_capture FROM public.billing_payment_captures c
  WHERE c.payment_id=p_razorpay_payment_id FOR UPDATE;
  IF FOUND THEN
    IF v_capture.attempt_id IS DISTINCT FROM v_attempt.id
      OR v_capture.amount_paise IS DISTINCT FROM p_amount_paise
      OR v_capture.currency IS DISTINCT FROM p_currency THEN
      RAISE EXCEPTION 'Captured payment reference conflicts with an earlier payment' USING ERRCODE='22023';
    END IF;
    RETURN QUERY SELECT v_order.id,v_order.site_id,v_order.template_id,v_order.duration_days,
      v_order.amount_due_inr,COALESCE(v_order.paid_at,v_capture.created_at),v_capture.disposition;
    RETURN;
  END IF;

  IF v_order.status='paid' THEN
    IF v_order.razorpay_payment_id=p_razorpay_payment_id THEN
      INSERT INTO public.billing_payment_captures(
        payment_id,attempt_id,billing_order_id,amount_paise,currency,disposition
      ) VALUES(p_razorpay_payment_id,v_attempt.id,v_order.id,p_amount_paise,p_currency,'fulfilled');
      UPDATE public.billing_payment_attempts
      SET provider_status='paid',captured_payment_id=p_razorpay_payment_id,updated_at=pg_catalog.now()
      WHERE id=v_attempt.id;
      v_disposition:='already_fulfilled';
    ELSE
      INSERT INTO public.billing_payment_captures(
        payment_id,attempt_id,billing_order_id,amount_paise,currency,disposition
      ) VALUES(p_razorpay_payment_id,v_attempt.id,v_order.id,p_amount_paise,p_currency,'duplicate_capture');
      UPDATE public.billing_payment_attempts
      SET provider_status='duplicate_capture',captured_payment_id=p_razorpay_payment_id,updated_at=pg_catalog.now()
      WHERE id=v_attempt.id;
      v_disposition:='duplicate_capture';
    END IF;
    RETURN QUERY SELECT v_order.id,v_order.site_id,v_order.template_id,v_order.duration_days,
      v_order.amount_due_inr,v_order.paid_at,v_disposition;
    RETURN;
  END IF;

  IF v_order.status='refunded' THEN
    INSERT INTO public.billing_payment_captures(
      payment_id,attempt_id,billing_order_id,amount_paise,currency,disposition
    ) VALUES(p_razorpay_payment_id,v_attempt.id,v_order.id,p_amount_paise,p_currency,'refund_review_required');
    UPDATE public.billing_payment_attempts
    SET provider_status='duplicate_capture',captured_payment_id=p_razorpay_payment_id,updated_at=pg_catalog.now()
    WHERE id=v_attempt.id;
    RETURN QUERY SELECT v_order.id,v_order.site_id,v_order.template_id,v_order.duration_days,
      v_order.amount_due_inr,v_order.paid_at,'refund_review_required'::text;
    RETURN;
  END IF;

  IF v_order.status NOT IN ('pending','failed','cancelled') THEN
    RAISE EXCEPTION 'Billing order is not eligible for captured-payment recovery' USING ERRCODE='22023';
  END IF;

  IF v_order.offer_id IS NOT NULL THEN
    UPDATE public.customer_plan_offers
    SET reserved_count=GREATEST(0,reserved_count-1),redeemed_count=redeemed_count+1
    WHERE id=v_order.offer_id AND redeemed_count<max_redemptions;
  END IF;

  SELECT GREATEST(pg_catalog.now(),
    COALESCE(pg_catalog.max(e.expires_at) FILTER(WHERE e.expires_at>pg_catalog.now()),pg_catalog.now()))
  INTO v_starts_at FROM public.site_publish_entitlements e
  WHERE e.site_id=v_order.site_id AND e.owner_id=v_order.owner_id;
  v_expires_at:=v_starts_at+(v_order.duration_days*interval '1 day');

  INSERT INTO public.site_publish_entitlements(
    site_id,owner_id,source,payment_reference,starts_at,expires_at,
    plan_template_id,plan_duration_days,price_paid_inr,storage_limit_mb,
    traffic_gb_per_30_days,products_or_services_limit,courses_limit,faculty_limit,
    vehicles_limit,drivers_limit,enquiries_per_30_days,enquiries_mode,
    booking_requests_per_30_days,support_tier
  ) VALUES(
    v_order.site_id,v_order.owner_id,'payment',p_razorpay_payment_id,v_starts_at,v_expires_at,
    v_order.template_id,v_order.duration_days,v_order.amount_due_inr,v_order.storage_limit_mb,
    v_order.traffic_gb_per_30_days,v_order.products_or_services_limit,v_order.courses_limit,
    v_order.faculty_limit,v_order.vehicles_limit,v_order.drivers_limit,
    v_order.enquiries_per_30_days,v_order.enquiries_mode,v_order.booking_requests_per_30_days,v_order.support_tier
  );

  INSERT INTO public.billing_payment_captures(
    payment_id,attempt_id,billing_order_id,amount_paise,currency,disposition
  ) VALUES(p_razorpay_payment_id,v_attempt.id,v_order.id,p_amount_paise,p_currency,'fulfilled');
  UPDATE public.billing_payment_attempts
  SET provider_status='paid',captured_payment_id=p_razorpay_payment_id,updated_at=pg_catalog.now()
  WHERE id=v_attempt.id;
  UPDATE public.billing_orders SET status='paid',razorpay_order_id=p_razorpay_order_id,
    razorpay_payment_id=p_razorpay_payment_id,paid_at=pg_catalog.now(),updated_at=pg_catalog.now(),
    failure_code=NULL,checkout_claimed_until=NULL
  WHERE id=v_order.id;
  RETURN QUERY SELECT v_order.id,v_order.site_id,v_order.template_id,v_order.duration_days,
    v_order.amount_due_inr,pg_catalog.now(),'fulfilled'::text;
END;
$$;
REVOKE ALL ON FUNCTION public.complete_billing_order(text,text,bigint,text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_billing_order(text,text,bigint,text) TO service_role;
