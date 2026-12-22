-- Harden checkout creation, failed-order transitions and concurrent renewals.
-- External provider calls remain outside SQL transactions; a short database lease
-- prevents simultaneous requests from creating competing provider orders.

ALTER TABLE public.billing_orders
  ADD COLUMN checkout_claimed_until timestamptz;

CREATE OR REPLACE FUNCTION public.claim_billing_order_checkout(p_order_id uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_order public.billing_orders%ROWTYPE;
BEGIN
  IF p_order_id IS NULL THEN
    RAISE EXCEPTION 'Invalid billing order' USING ERRCODE='22023';
  END IF;
  SELECT b.* INTO v_order FROM public.billing_orders b
  WHERE b.id=p_order_id FOR UPDATE;
  IF NOT FOUND OR v_order.status<>'pending' OR v_order.expires_at<=pg_catalog.now()
    OR v_order.razorpay_order_id IS NOT NULL THEN
    RETURN false;
  END IF;
  IF v_order.checkout_claimed_until IS NOT NULL
    AND v_order.checkout_claimed_until>pg_catalog.now() THEN
    RETURN false;
  END IF;
  UPDATE public.billing_orders
  SET checkout_claimed_until=pg_catalog.now()+interval '30 seconds',
      updated_at=pg_catalog.now()
  WHERE id=p_order_id;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_billing_order_checkout(uuid)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_billing_order_checkout(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.attach_razorpay_order(p_order_id uuid,p_razorpay_order_id text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_order public.billing_orders%ROWTYPE;
BEGIN
  IF p_order_id IS NULL OR p_razorpay_order_id IS NULL
    OR p_razorpay_order_id !~ '^order_[A-Za-z0-9]{8,40}$' THEN
    RAISE EXCEPTION 'Invalid payment order reference' USING ERRCODE='22023';
  END IF;
  SELECT b.* INTO v_order FROM public.billing_orders b
  WHERE b.id=p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Billing order is unavailable' USING ERRCODE='P0002'; END IF;
  IF v_order.status<>'pending' THEN
    RAISE EXCEPTION 'Billing order is no longer payable' USING ERRCODE='55000';
  END IF;
  IF v_order.razorpay_order_id IS NOT NULL THEN
    IF v_order.razorpay_order_id IS DISTINCT FROM p_razorpay_order_id THEN
      RAISE EXCEPTION 'Billing order already has a different payment reference' USING ERRCODE='22023';
    END IF;
    RETURN true;
  END IF;
  UPDATE public.billing_orders
  SET razorpay_order_id=p_razorpay_order_id,checkout_claimed_until=NULL,updated_at=pg_catalog.now()
  WHERE id=p_order_id;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.attach_razorpay_order(uuid,text)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.attach_razorpay_order(uuid,text) TO service_role;

-- Only trusted server code can mark a provider-order-less attempt failed.
-- An attached provider order is never invalidated by a checkout retry failure.
CREATE OR REPLACE FUNCTION public.fail_billing_order(p_order_id uuid,p_failure_code text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_offer_id uuid;
BEGIN
  IF p_order_id IS NULL THEN
    RAISE EXCEPTION 'Invalid billing order' USING ERRCODE='22023';
  END IF;
  UPDATE public.billing_orders
  SET status='failed',
      failure_code=pg_catalog.left(COALESCE(p_failure_code,'PAYMENT_SETUP_FAILED'),80),
      checkout_claimed_until=NULL,updated_at=pg_catalog.now()
  WHERE id=p_order_id AND status='pending'
    AND razorpay_order_id IS NULL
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
REVOKE ALL ON FUNCTION public.fail_billing_order(uuid,text)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fail_billing_order(uuid,text) TO service_role;

-- Provider-verified captured payments may arrive after local checkout expiry.
-- A provider-attached order remains recoverable even if an older version marked
-- it failed/cancelled. Site-level advisory locking serializes renewal extension.
CREATE OR REPLACE FUNCTION public.complete_billing_order(
  p_razorpay_order_id text,p_razorpay_payment_id text,p_amount_paise bigint,p_currency text
)
RETURNS TABLE(order_id uuid,site_id uuid,template_id text,duration_days integer,paid_amount_inr integer,paid_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE
  v_order public.billing_orders%ROWTYPE;
  v_starts_at timestamptz;
  v_expires_at timestamptz;
BEGIN
  IF p_razorpay_order_id IS NULL OR p_razorpay_order_id !~ '^order_[A-Za-z0-9]{8,40}$'
    OR p_razorpay_payment_id IS NULL OR p_razorpay_payment_id !~ '^pay_[A-Za-z0-9]{8,40}$'
    OR p_amount_paise IS NULL OR p_amount_paise<1 OR p_currency IS DISTINCT FROM 'INR' THEN
    RAISE EXCEPTION 'Invalid captured payment details' USING ERRCODE='22023';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('razorpay-order:'||p_razorpay_order_id,0));
  SELECT b.* INTO v_order FROM public.billing_orders b
  WHERE b.razorpay_order_id=p_razorpay_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Billing order is unavailable' USING ERRCODE='P0002'; END IF;

  IF v_order.status='paid' THEN
    IF v_order.razorpay_payment_id IS DISTINCT FROM p_razorpay_payment_id
      OR v_order.amount_due_inr*100::bigint IS DISTINCT FROM p_amount_paise THEN
      RAISE EXCEPTION 'A different payment is already attached to this order' USING ERRCODE='22023';
    END IF;
    RETURN QUERY SELECT v_order.id,v_order.site_id,v_order.template_id,v_order.duration_days,
      v_order.amount_due_inr,v_order.paid_at;
    RETURN;
  END IF;
  IF v_order.status NOT IN('pending','failed','cancelled')
    OR v_order.amount_due_inr*100::bigint IS DISTINCT FROM p_amount_paise
    OR v_order.currency IS DISTINCT FROM p_currency THEN
    RAISE EXCEPTION 'Captured payment does not match a recoverable billing order' USING ERRCODE='22023';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('site-publishing-renewal:'||v_order.site_id::text,0)
  );

  IF v_order.offer_id IS NOT NULL THEN
    -- Captured funds must still be fulfilled if a legacy expiry/failure path
    -- already released the reservation or the offer counter was reconciled.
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

  UPDATE public.billing_orders SET status='paid',razorpay_payment_id=p_razorpay_payment_id,
    paid_at=pg_catalog.now(),updated_at=pg_catalog.now(),failure_code=NULL,checkout_claimed_until=NULL
  WHERE id=v_order.id;
  RETURN QUERY SELECT v_order.id,v_order.site_id,v_order.template_id,v_order.duration_days,
    v_order.amount_due_inr,pg_catalog.now();
END;
$$;
REVOKE ALL ON FUNCTION public.complete_billing_order(text,text,bigint,text)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.complete_billing_order(text,text,bigint,text) TO service_role;
