-- Final launch billing policy: all new orders use the full published catalogue price.
-- This migration intentionally supersedes the earlier fixed-price first-purchase offer
-- function from 20261222013000. Existing orders retain their immutable price snapshots.
-- Do not remove offer columns/tables: historical billing records may still reference them.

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

  WITH expired AS (
    UPDATE public.billing_orders b SET status='cancelled',updated_at=pg_catalog.now(),failure_code='ORDER_EXPIRED'
    WHERE b.owner_id=v_owner_id AND b.status='pending' AND b.expires_at<=pg_catalog.now()
      AND b.razorpay_order_id IS NULL
      AND (b.checkout_claimed_until IS NULL OR b.checkout_claimed_until<=pg_catalog.now())
    RETURNING b.offer_id
  ), released AS (
    SELECT offer_id,pg_catalog.count(*)::integer AS amount
    FROM expired WHERE offer_id IS NOT NULL GROUP BY offer_id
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
  -- percentage-based personal offers remain supported and are snapshotted.
  SELECT o.* INTO v_offer FROM public.customer_plan_offers o
  WHERE o.owner_id=v_owner_id AND o.active AND o.fixed_price_inr IS NULL
    AND o.starts_at<=pg_catalog.now() AND o.expires_at>pg_catalog.now()
    AND o.redeemed_count+o.reserved_count<o.max_redemptions
    AND (o.site_id IS NULL OR o.site_id=p_site_id)
    AND (o.template_id IS NULL OR o.template_id=v_template_id)
  ORDER BY (o.site_id IS NOT NULL) DESC,(o.template_id IS NOT NULL) DESC,
    o.discount_percent DESC,o.created_at
  LIMIT 1 FOR UPDATE;
  IF FOUND THEN
    v_offer_id:=v_offer.id;
    v_discount:=v_offer.discount_percent;
    UPDATE public.customer_plan_offers SET reserved_count=reserved_count+1 WHERE id=v_offer_id;
  END IF;
  v_amount:=pg_catalog.ceil(v_plan.price_inr*(100-v_discount)/100.0)::integer;
  INSERT INTO public.billing_orders(
    owner_id,site_id,template_id,duration_days,base_price_inr,discount_percent,amount_due_inr,
    offer_id,request_key,expires_at,storage_limit_mb,traffic_gb_per_30_days,
    products_or_services_limit,courses_limit,faculty_limit,vehicles_limit,drivers_limit,
    enquiries_per_30_days,enquiries_mode,booking_requests_per_30_days,support_tier
  ) VALUES(
    v_owner_id,p_site_id,v_template_id,p_duration_days,v_plan.price_inr,v_discount,v_amount,
    v_offer_id,p_request_key,pg_catalog.now()+interval '20 minutes',v_plan.storage_mb,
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
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.expire_unpaid_billing_order(uuid,text,boolean) TO service_role;
