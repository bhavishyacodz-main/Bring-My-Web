-- Prevent delayed provider captures from restoring publication access after a full refund.
-- Record the late capture for reconciliation, but never fulfil the refunded order again.
CREATE OR REPLACE FUNCTION public.complete_billing_order(
  p_razorpay_order_id text,
  p_razorpay_payment_id text,
  p_amount_paise bigint,
  p_currency text
)
RETURNS TABLE(
  order_id uuid,
  site_id uuid,
  template_id text,
  duration_days integer,
  paid_amount_inr integer,
  paid_at timestamptz,
  disposition text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=''
AS $function$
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
$function$;

REVOKE ALL ON FUNCTION public.complete_billing_order(text,text,bigint,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.complete_billing_order(text,text,bigint,text) TO service_role;
