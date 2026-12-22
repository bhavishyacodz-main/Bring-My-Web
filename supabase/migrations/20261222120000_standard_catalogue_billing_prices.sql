-- Final launch billing policy: all new orders use the full published catalogue price.
-- This migration intentionally supersedes the earlier fixed-price first-purchase offer
-- function from 20261222013000. Existing orders retain their immutable price snapshots.
-- Do not remove offer columns/tables: historical billing records may still reference them.

-- Track offer reservations per billing order so late captures cannot
-- decrement another checkout's aggregate reservation.
ALTER TABLE public.billing_orders
  ADD COLUMN offer_reserved boolean NOT NULL DEFAULT false;
UPDATE public.billing_orders
SET offer_reserved=true
WHERE status='pending' AND offer_id IS NOT NULL;

-- Captured late payments are real redemptions even if a later checkout has
-- already reserved the last slot. New reservations remain blocked by the
-- existing redeemed_count + reserved_count < max_redemptions eligibility check.
ALTER TABLE public.customer_plan_offers
  DROP CONSTRAINT customer_plan_offers_redemptions_check;
ALTER TABLE public.customer_plan_offers
  ADD CONSTRAINT customer_plan_offers_redemptions_check CHECK (
    max_redemptions>0 AND redeemed_count>=0 AND reserved_count>=0
  );

-- Retire any unused automatic fixed-price first-purchase offers. Existing
-- pending billing orders keep their immutable amount and reservation snapshot.
UPDATE public.customer_plan_offers
SET active=false
WHERE active AND fixed_price_inr=CASE template_id
  WHEN 'tpl_biostudio_v1' THEN 99
  WHEN 'tpl_skillbridge_education_v1' THEN 199
  WHEN 'tpl_rentanything_auto_v1' THEN 399
  ELSE NULL
END AND discount_percent=0 AND max_redemptions=1;

CREATE OR REPLACE FUNCTION public.create_billing_order(
  p_site_id uuid,p_duration_days integer,p_request_key uuid
)
RETURNS TABLE(
  order_id uuid,site_id uuid,template_id text,duration_days integer,
  base_price_inr integer,discount_percent integer,amount_due_inr integer,
  currency text,razorpay_order_id text,status text,expires_at timestamptz
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE
  v_owner_id uuid:=auth.uid();
  v_template_id text;
  v_plan public.commercial_plan_catalog%ROWTYPE;
  v_offer public.customer_plan_offers%ROWTYPE;
  v_offer_id uuid;
  v_discount integer:=0;
  v_offer_price integer;
  v_amount integer;
  v_order public.billing_orders%ROWTYPE;
BEGIN
  IF v_owner_id IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
  IF p_site_id IS NULL OR p_request_key IS NULL OR p_duration_days IS NULL
    OR p_duration_days NOT IN(7,30,90,180,365) THEN
    RAISE EXCEPTION 'Invalid billing order request' USING ERRCODE='22023';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('billing-request:'||v_owner_id::text||':'||p_request_key::text,0)
  );

  WITH expired_reserved AS (
    UPDATE public.billing_orders b
    SET status='cancelled',offer_reserved=false,updated_at=pg_catalog.now(),failure_code='ORDER_EXPIRED'
    WHERE b.owner_id=v_owner_id AND b.status='pending' AND b.expires_at<=pg_catalog.now()
      AND b.razorpay_order_id IS NULL AND b.offer_reserved
      AND (b.checkout_claimed_until IS NULL OR b.checkout_claimed_until<=pg_catalog.now())
    RETURNING b.offer_id
  ), expired_unreserved AS (
    UPDATE public.billing_orders b
    SET status='cancelled',updated_at=pg_catalog.now(),failure_code='ORDER_EXPIRED'
    WHERE b.owner_id=v_owner_id AND b.status='pending' AND b.expires_at<=pg_catalog.now()
      AND b.razorpay_order_id IS NULL AND NOT b.offer_reserved
      AND (b.checkout_claimed_until IS NULL OR b.checkout_claimed_until<=pg_catalog.now())
    RETURNING b.id
  ), released AS (
    SELECT offer_id,pg_catalog.count(*)::integer AS amount
    FROM expired_reserved WHERE offer_id IS NOT NULL GROUP BY offer_id
  )
  UPDATE public.customer_plan_offers o
  SET reserved_count=GREATEST(0,o.reserved_count-released.amount)
  FROM released WHERE o.id=released.offer_id;

  SELECT b.* INTO v_order FROM public.billing_orders b
  WHERE b.owner_id=v_owner_id AND b.request_key=p_request_key;
  IF FOUND THEN
    IF v_order.site_id IS DISTINCT FROM p_site_id OR v_order.duration_days IS DISTINCT FROM p_duration_days THEN
      RAISE EXCEPTION 'Billing request key was reused for a different purchase' USING ERRCODE='22023';
    END IF;
    RETURN QUERY SELECT v_order.id,v_order.site_id,v_order.template_id,v_order.duration_days,
      v_order.base_price_inr,v_order.discount_percent,v_order.amount_due_inr,v_order.currency,
      v_order.razorpay_order_id,v_order.status,v_order.expires_at;
    RETURN;
  END IF;

  SELECT s.template_id INTO v_template_id FROM public.sites s
  WHERE s.id=p_site_id AND s.user_id=v_owner_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Website is unavailable' USING ERRCODE='P0002'; END IF;

  SELECT b.* INTO v_order FROM public.billing_orders b
  WHERE b.owner_id=v_owner_id AND b.site_id=p_site_id AND b.status='pending'
    -- A provider-attached checkout remains recoverable after local expiry. The
    -- API must reconcile it with Razorpay before another billing order is made.
    AND (b.expires_at>pg_catalog.now() OR b.razorpay_order_id IS NOT NULL
      OR b.checkout_claimed_until>pg_catalog.now())
  ORDER BY b.created_at DESC LIMIT 1 FOR UPDATE;
  IF FOUND THEN
    IF v_order.duration_days IS DISTINCT FROM p_duration_days THEN
      RAISE EXCEPTION 'A different publishing checkout is already pending for this website' USING ERRCODE='P0001';
    END IF;
    RETURN QUERY SELECT v_order.id,v_order.site_id,v_order.template_id,v_order.duration_days,
      v_order.base_price_inr,v_order.discount_percent,v_order.amount_due_inr,v_order.currency,
      v_order.razorpay_order_id,v_order.status,v_order.expires_at;
    RETURN;
  END IF;

  SELECT p.* INTO v_plan FROM public.commercial_plan_catalog p
  WHERE p.template_id=v_template_id AND p.duration_days=p_duration_days AND p.is_active;
  IF NOT FOUND THEN RAISE EXCEPTION 'The selected publishing plan is unavailable' USING ERRCODE='22023'; END IF;

  -- Automatic fixed-price first-purchase offers are disabled. Explicitly issued
  -- separately issued personal offers remain supported and are snapshotted.
  SELECT o.* INTO v_offer FROM public.customer_plan_offers o
  WHERE o.owner_id=v_owner_id AND o.active
    AND o.starts_at<=pg_catalog.now() AND o.expires_at>pg_catalog.now()
    AND o.redeemed_count+o.reserved_count<o.max_redemptions
    AND (o.site_id IS NULL OR o.site_id=p_site_id)
    AND (o.template_id IS NULL OR o.template_id=v_template_id)
  ORDER BY (o.site_id IS NOT NULL) DESC,(o.template_id IS NOT NULL) DESC,
    (o.fixed_price_inr IS NOT NULL) DESC,o.discount_percent DESC,o.created_at
  LIMIT 1 FOR UPDATE;
  IF FOUND THEN
    IF v_offer.fixed_price_inr IS NOT NULL THEN
      IF p_duration_days<>30 OR v_offer.fixed_price_inr>=v_plan.price_inr THEN
        RAISE EXCEPTION 'Fixed-price offer does not apply to this plan' USING ERRCODE='22023';
      END IF;
      v_offer_price:=v_offer.fixed_price_inr;
    ELSE
      v_discount:=v_offer.discount_percent;
    END IF;
    v_offer_id:=v_offer.id;
    UPDATE public.customer_plan_offers SET reserved_count=reserved_count+1 WHERE id=v_offer_id;
  END IF;
  v_amount:=COALESCE(v_offer_price,
    pg_catalog.ceil(v_plan.price_inr*(100-v_discount)/100.0)::integer);
  INSERT INTO public.billing_orders(
    owner_id,site_id,template_id,duration_days,base_price_inr,discount_percent,amount_due_inr,
    offer_price_inr,offer_id,offer_reserved,request_key,expires_at,storage_limit_mb,traffic_gb_per_30_days,
    products_or_services_limit,courses_limit,faculty_limit,vehicles_limit,drivers_limit,
    enquiries_per_30_days,enquiries_mode,booking_requests_per_30_days,support_tier
  ) VALUES(
    v_owner_id,p_site_id,v_template_id,p_duration_days,v_plan.price_inr,v_discount,v_amount,
    v_offer_price,v_offer_id,(v_offer_id IS NOT NULL),p_request_key,pg_catalog.now()+interval '20 minutes',v_plan.storage_mb,
    v_plan.traffic_gb_per_30_days,v_plan.products_or_services_limit,v_plan.courses_limit,
    v_plan.faculty_limit,v_plan.vehicles_limit,v_plan.drivers_limit,
    v_plan.enquiries_per_30_days,v_plan.enquiries_mode,v_plan.booking_requests_per_30_days,v_plan.support_tier
  ) RETURNING * INTO v_order;

  RETURN QUERY SELECT v_order.id,v_order.site_id,v_order.template_id,v_order.duration_days,
    v_order.base_price_inr,v_order.discount_percent,v_order.amount_due_inr,v_order.currency,
    v_order.razorpay_order_id,v_order.status,v_order.expires_at;
END;
$$;
REVOKE ALL ON FUNCTION public.create_billing_order(uuid,integer,uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.create_billing_order(uuid,integer,uuid) TO authenticated;



-- Release only the reservation owned by the failed billing order.
CREATE OR REPLACE FUNCTION public.fail_billing_order(p_order_id uuid,p_failure_code text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE
  v_offer_id uuid;
  v_offer_reserved boolean;
BEGIN
  IF p_order_id IS NULL THEN
    RAISE EXCEPTION 'Invalid billing order' USING ERRCODE='22023';
  END IF;
  UPDATE public.billing_orders
  SET status='failed',failure_code=pg_catalog.left(COALESCE(p_failure_code,'PAYMENT_SETUP_FAILED'),80),
      checkout_claimed_until=NULL,updated_at=pg_catalog.now()
  WHERE id=p_order_id AND status='pending' AND razorpay_order_id IS NULL
  RETURNING offer_id,offer_reserved INTO v_offer_id,v_offer_reserved;
  IF NOT FOUND THEN RETURN false; END IF;
  IF v_offer_id IS NOT NULL AND v_offer_reserved THEN
    UPDATE public.customer_plan_offers
    SET reserved_count=GREATEST(0,reserved_count-1)
    WHERE id=v_offer_id;
    UPDATE public.billing_orders SET offer_reserved=false WHERE id=p_order_id;
  END IF;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.fail_billing_order(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fail_billing_order(uuid,text) TO service_role;

-- A provider-confirmed expired order can be released even if the local 20-minute
-- checkout window has not elapsed yet. The API calls this only after checking
-- every provider payment and confirming there is no capture or unresolved attempt.
CREATE OR REPLACE FUNCTION public.expire_unpaid_billing_order(
  p_order_id uuid, p_provider_order_status text, p_no_captured_payment boolean
)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE
  v_offer_id uuid;
  v_offer_reserved boolean;
  v_provider_order_id text;
  v_attempt_id uuid;
BEGIN
  IF p_order_id IS NULL OR p_provider_order_status IS DISTINCT FROM 'expired'
    OR p_no_captured_payment IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Provider expiry was not confirmed' USING ERRCODE='22023';
  END IF;
  SELECT b.razorpay_order_id INTO v_provider_order_id
  FROM public.billing_orders b
  WHERE b.id=p_order_id AND b.status='pending'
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
  RETURNING offer_id,offer_reserved INTO v_offer_id,v_offer_reserved;
  IF NOT FOUND THEN RETURN false; END IF;
  IF v_offer_id IS NOT NULL AND v_offer_reserved THEN
    UPDATE public.customer_plan_offers
    SET reserved_count=GREATEST(0,reserved_count-1)
    WHERE id=v_offer_id;
    UPDATE public.billing_orders SET offer_reserved=false WHERE id=p_order_id;
  END IF;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.expire_unpaid_billing_order(uuid,text,boolean)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.expire_unpaid_billing_order(uuid,text,boolean) TO service_role;

CREATE OR REPLACE FUNCTION public.complete_billing_order(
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
    IF v_order.offer_reserved THEN
      UPDATE public.customer_plan_offers
      SET reserved_count=GREATEST(0,reserved_count-1),redeemed_count=redeemed_count+1
      WHERE id=v_order.offer_id;
    ELSE
      -- A delayed capture can arrive after the reservation was safely released
      -- and another order reserved the final slot. Count the captured purchase
      -- without decrementing another order's reservation.
      UPDATE public.customer_plan_offers
      SET redeemed_count=redeemed_count+1
      WHERE id=v_order.offer_id;
    END IF;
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
    failure_code=NULL,checkout_claimed_until=NULL,offer_reserved=false
  WHERE id=v_order.id;
  RETURN QUERY SELECT v_order.id,v_order.site_id,v_order.template_id,v_order.duration_days,
    v_order.amount_due_inr,pg_catalog.now(),'fulfilled'::text;
END;
$$;
REVOKE ALL ON FUNCTION public.complete_billing_order(text,text,bigint,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.complete_billing_order(text,text,bigint,text) TO service_role;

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
  WHERE b.id=p_order_id AND b.status='pending' -- Provider-confirmed final failures may be retried immediately; local expiry is not required.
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
REVOKE ALL ON FUNCTION public.replace_failed_razorpay_billing_order(uuid,text,text,integer,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.replace_failed_razorpay_billing_order(uuid,text,text,integer,boolean) TO service_role;
