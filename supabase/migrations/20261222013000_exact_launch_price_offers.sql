-- Exact fixed-price first-purchase offers. Existing percentage offers remain supported.
-- This migration is additive and does not activate or call a payment provider.

ALTER TABLE public.customer_plan_offers
  ADD COLUMN fixed_price_inr integer;
ALTER TABLE public.customer_plan_offers
  DROP CONSTRAINT customer_plan_offers_discount_check;
ALTER TABLE public.customer_plan_offers
  ADD CONSTRAINT customer_plan_offers_price_check CHECK (
    (fixed_price_inr IS NULL AND discount_percent BETWEEN 1 AND 90)
    OR (fixed_price_inr IS NOT NULL AND fixed_price_inr > 0 AND discount_percent = 0)
  );

ALTER TABLE public.billing_orders
  ADD COLUMN offer_price_inr integer;
ALTER TABLE public.billing_orders
  DROP CONSTRAINT billing_orders_price_check;
ALTER TABLE public.billing_orders
  ADD CONSTRAINT billing_orders_price_check CHECK (
    base_price_inr > 0
    AND discount_percent BETWEEN 0 AND 90
    AND amount_due_inr BETWEEN 1 AND base_price_inr
    AND (
      (offer_price_inr IS NULL
        AND amount_due_inr = pg_catalog.ceil(base_price_inr * (100-discount_percent) / 100.0)::integer)
      OR
      (offer_price_inr IS NOT NULL
        AND offer_price_inr > 0
        AND discount_percent = 0
        AND amount_due_inr = offer_price_inr)
    )
  );

CREATE OR REPLACE FUNCTION public.create_billing_order(
  p_site_id uuid, p_duration_days integer, p_request_key uuid
)
RETURNS TABLE(
  order_id uuid, site_id uuid, template_id text, duration_days integer,
  base_price_inr integer, discount_percent integer, amount_due_inr integer,
  currency text, razorpay_order_id text, status text, expires_at timestamptz
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE
  v_owner_id uuid := auth.uid();
  v_template_id text;
  v_plan public.commercial_plan_catalog%ROWTYPE;
  v_offer public.customer_plan_offers%ROWTYPE;
  v_offer_id uuid;
  v_discount integer := 0;
  v_offer_price integer;
  v_amount integer;
  v_order public.billing_orders%ROWTYPE;
  v_launch_price integer;
BEGIN
  IF v_owner_id IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
  IF p_site_id IS NULL OR p_request_key IS NULL OR p_duration_days IS NULL
    OR p_duration_days NOT IN (7,30,90,180,365) THEN
    RAISE EXCEPTION 'Invalid billing order request' USING ERRCODE='22023';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('billing-request:'||v_owner_id::text||':'||p_request_key::text,0)
  );
  -- Serialize first-purchase eligibility across all websites owned by the account.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('billing-first-offer:'||v_owner_id::text,0)
  );

  WITH expired AS (
    UPDATE public.billing_orders b
    SET status='cancelled', updated_at=pg_catalog.now(), failure_code='ORDER_EXPIRED'
    WHERE b.owner_id=v_owner_id AND b.status='pending' AND b.expires_at<=pg_catalog.now()
    RETURNING b.offer_id
  ), released AS (
    SELECT offer_id, pg_catalog.count(*)::integer AS amount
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
    AND b.expires_at>pg_catalog.now()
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

  -- Automatically issue the exact launch offer only for the first paid 30-day
  -- purchase on this account. A pre-existing pending/failed order does not count.
  IF p_duration_days=30
    AND NOT EXISTS (
      SELECT 1 FROM public.billing_orders b
      WHERE b.owner_id=v_owner_id AND b.duration_days=30 AND b.status IN ('paid','refunded')
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.customer_plan_offers o
      WHERE o.owner_id=v_owner_id AND o.fixed_price_inr IS NOT NULL
    ) THEN
    v_launch_price := CASE v_template_id
      WHEN 'tpl_biostudio_v1' THEN 99
      WHEN 'tpl_skillbridge_education_v1' THEN 199
      WHEN 'tpl_rentanything_auto_v1' THEN 399
      ELSE NULL
    END;
    IF v_launch_price IS NOT NULL AND v_plan.price_inr = (CASE v_template_id
      WHEN 'tpl_biostudio_v1' THEN 199
      WHEN 'tpl_skillbridge_education_v1' THEN 349
      WHEN 'tpl_rentanything_auto_v1' THEN 599
      ELSE NULL
    END) THEN
      INSERT INTO public.customer_plan_offers(
        owner_id,site_id,template_id,discount_percent,fixed_price_inr,
        starts_at,expires_at,max_redemptions
      ) VALUES(
        v_owner_id,p_site_id,v_template_id,0,v_launch_price,
        pg_catalog.now(),pg_catalog.now()+interval '30 days',1
      );
    END IF;
  END IF;

  SELECT o.* INTO v_offer FROM public.customer_plan_offers o
  WHERE o.owner_id=v_owner_id AND o.active
    AND o.starts_at<=pg_catalog.now() AND o.expires_at>pg_catalog.now()
    AND o.redeemed_count+o.reserved_count<o.max_redemptions
    AND (o.site_id IS NULL OR o.site_id=p_site_id)
    AND (o.template_id IS NULL OR o.template_id=v_template_id)
    -- Fixed-price offers are for 30-day plans only; ignore them on other durations.
    AND (o.fixed_price_inr IS NULL OR p_duration_days=30)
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
    UPDATE public.customer_plan_offers
    SET reserved_count=reserved_count+1 WHERE id=v_offer_id;
  END IF;

  v_amount:=COALESCE(v_offer_price,
    pg_catalog.ceil(v_plan.price_inr*(100-v_discount)/100.0)::integer);
  INSERT INTO public.billing_orders(
    owner_id,site_id,template_id,duration_days,base_price_inr,discount_percent,
    amount_due_inr,offer_price_inr,offer_id,request_key,expires_at,
    storage_limit_mb,traffic_gb_per_30_days,products_or_services_limit,courses_limit,
    faculty_limit,vehicles_limit,drivers_limit,enquiries_per_30_days,enquiries_mode,
    booking_requests_per_30_days,support_tier
  ) VALUES(
    v_owner_id,p_site_id,v_template_id,p_duration_days,v_plan.price_inr,v_discount,
    v_amount,v_offer_price,v_offer_id,p_request_key,pg_catalog.now()+interval '20 minutes',
    v_plan.storage_mb,v_plan.traffic_gb_per_30_days,v_plan.products_or_services_limit,
    v_plan.courses_limit,v_plan.faculty_limit,v_plan.vehicles_limit,v_plan.drivers_limit,
    v_plan.enquiries_per_30_days,v_plan.enquiries_mode,v_plan.booking_requests_per_30_days,
    v_plan.support_tier
  ) RETURNING * INTO v_order;

  RETURN QUERY SELECT v_order.id,v_order.site_id,v_order.template_id,v_order.duration_days,
    v_order.base_price_inr,v_order.discount_percent,v_order.amount_due_inr,v_order.currency,
    v_order.razorpay_order_id,v_order.status,v_order.expires_at;
END;
$$;

REVOKE ALL ON FUNCTION public.create_billing_order(uuid,integer,uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.create_billing_order(uuid,integer,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.grant_customer_fixed_price_offer(
  p_owner_id uuid, p_site_id uuid, p_template_id text, p_fixed_price_inr integer,
  p_starts_at timestamptz, p_expires_at timestamptz, p_max_redemptions integer
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_id uuid; v_plan_price integer;
BEGIN
  IF p_owner_id IS NULL OR p_template_id NOT IN (
      'tpl_biostudio_v1','tpl_skillbridge_education_v1','tpl_rentanything_auto_v1')
    OR p_fixed_price_inr IS NULL OR p_fixed_price_inr NOT BETWEEN 1 AND 10000000
    OR p_starts_at IS NULL OR p_expires_at IS NULL OR p_expires_at<=p_starts_at
    OR p_max_redemptions IS NULL OR p_max_redemptions<1 THEN
    RAISE EXCEPTION 'Invalid fixed-price offer parameters' USING ERRCODE='22023';
  END IF;
  SELECT p.price_inr INTO v_plan_price
  FROM public.commercial_plan_catalog p
  WHERE p.template_id=p_template_id AND p.duration_days=30 AND p.is_active;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The 30-day plan is unavailable for this offer' USING ERRCODE='P0002';
  END IF;
  IF p_fixed_price_inr>=v_plan_price THEN
    RAISE EXCEPTION 'Fixed offer price must be below the current 30-day plan price' USING ERRCODE='22023';
  END IF;
  IF p_site_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.sites s
    WHERE s.id=p_site_id AND s.user_id=p_owner_id AND s.template_id=p_template_id
  ) THEN
    RAISE EXCEPTION 'Offer website is unavailable' USING ERRCODE='P0002';
  END IF;
  INSERT INTO public.customer_plan_offers(
    owner_id,site_id,template_id,discount_percent,fixed_price_inr,
    starts_at,expires_at,max_redemptions
  ) VALUES(
    p_owner_id,p_site_id,p_template_id,0,p_fixed_price_inr,
    p_starts_at,p_expires_at,p_max_redemptions
  ) RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.grant_customer_fixed_price_offer(uuid,uuid,text,integer,timestamptz,timestamptz,integer)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.grant_customer_fixed_price_offer(uuid,uuid,text,integer,timestamptz,timestamptz,integer)
  TO service_role;
