-- Version 1.0 billing orders, personalized offers and idempotent payment fulfilment.
-- The application creates Razorpay orders in Test Mode. Only the signed webhook
-- completion RPC can mark an order paid and grant the captured plan snapshot.

CREATE TABLE public.customer_plan_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  site_id uuid REFERENCES public.sites(id) ON DELETE RESTRICT,
  template_id text,
  discount_percent integer NOT NULL,
  starts_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  expires_at timestamptz NOT NULL,
  max_redemptions integer NOT NULL DEFAULT 1,
  redeemed_count integer NOT NULL DEFAULT 0,
  reserved_count integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT customer_plan_offers_discount_check CHECK(discount_percent BETWEEN 1 AND 90),
  CONSTRAINT customer_plan_offers_window_check CHECK(expires_at>starts_at),
  CONSTRAINT customer_plan_offers_redemptions_check CHECK(
    max_redemptions>0 AND redeemed_count>=0 AND reserved_count>=0
    AND redeemed_count+reserved_count<=max_redemptions
  ),
  CONSTRAINT customer_plan_offers_template_check CHECK(
    template_id IS NULL OR template_id IN(
      'tpl_biostudio_v1','tpl_skillbridge_education_v1','tpl_rentanything_auto_v1'
    )
  )
);
CREATE INDEX customer_plan_offers_owner_active_idx
  ON public.customer_plan_offers(owner_id,expires_at)
  WHERE active;

CREATE TABLE public.billing_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  site_id uuid NOT NULL REFERENCES public.sites(id) ON DELETE RESTRICT,
  template_id text NOT NULL,
  duration_days integer NOT NULL,
  base_price_inr integer NOT NULL,
  discount_percent integer NOT NULL DEFAULT 0,
  amount_due_inr integer NOT NULL,
  currency text NOT NULL DEFAULT 'INR',
  offer_id uuid REFERENCES public.customer_plan_offers(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'pending',
  request_key uuid NOT NULL,
  razorpay_order_id text,
  razorpay_payment_id text,
  storage_limit_mb integer NOT NULL,
  traffic_gb_per_30_days integer NOT NULL,
  products_or_services_limit integer,
  courses_limit integer,
  faculty_limit integer,
  vehicles_limit integer,
  drivers_limit integer,
  enquiries_per_30_days integer,
  enquiries_mode text NOT NULL,
  booking_requests_per_30_days integer,
  support_tier text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  expires_at timestamptz NOT NULL,
  paid_at timestamptz,
  failure_code text,
  CONSTRAINT billing_orders_duration_check CHECK(duration_days IN(7,30,90,180,365)),
  CONSTRAINT billing_orders_price_check CHECK(
    base_price_inr>0 AND discount_percent BETWEEN 0 AND 90
    AND amount_due_inr BETWEEN 1 AND base_price_inr
    AND amount_due_inr=pg_catalog.ceil(base_price_inr*(100-discount_percent)/100.0)::integer
  ),
  CONSTRAINT billing_orders_currency_check CHECK(currency='INR'),
  CONSTRAINT billing_orders_status_check CHECK(status IN('pending','paid','failed','cancelled','refunded')),
  CONSTRAINT billing_orders_template_check CHECK(template_id IN(
    'tpl_biostudio_v1','tpl_skillbridge_education_v1','tpl_rentanything_auto_v1'
  )),
  CONSTRAINT billing_orders_plan_snapshot_check CHECK(
    storage_limit_mb>0 AND traffic_gb_per_30_days>0
    AND enquiries_mode IN('limited','whatsapp-based')
    AND support_tier IN('standard','priority')
  ),
  CONSTRAINT billing_orders_payment_fields_check CHECK(
    (status='paid' AND razorpay_order_id IS NOT NULL AND razorpay_payment_id IS NOT NULL AND paid_at IS NOT NULL)
    OR status<>'paid'
  ),
  CONSTRAINT billing_orders_owner_request_unique UNIQUE(owner_id,request_key)
);
CREATE UNIQUE INDEX billing_orders_razorpay_order_unique
  ON public.billing_orders(razorpay_order_id) WHERE razorpay_order_id IS NOT NULL;
CREATE UNIQUE INDEX billing_orders_razorpay_payment_unique
  ON public.billing_orders(razorpay_payment_id) WHERE razorpay_payment_id IS NOT NULL;
CREATE UNIQUE INDEX billing_orders_one_pending_per_site_idx
  ON public.billing_orders(owner_id,site_id) WHERE status='pending';
CREATE INDEX billing_orders_owner_history_idx
  ON public.billing_orders(owner_id,created_at DESC);

ALTER TABLE public.customer_plan_offers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.customer_plan_offers FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT,UPDATE ON public.customer_plan_offers TO service_role;

ALTER TABLE public.billing_orders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_orders FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.billing_orders TO authenticated;
GRANT SELECT,INSERT,UPDATE ON public.billing_orders TO service_role;
CREATE POLICY billing_orders_select_own ON public.billing_orders
  FOR SELECT TO authenticated USING(owner_id=(SELECT auth.uid()));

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

  SELECT o.* INTO v_offer FROM public.customer_plan_offers o
  WHERE o.owner_id=v_owner_id AND o.active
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
  IF v_order.status<>'pending' OR v_order.expires_at<=pg_catalog.now() THEN
    RAISE EXCEPTION 'Billing order is no longer payable' USING ERRCODE='55000';
  END IF;
  IF v_order.razorpay_order_id IS NOT NULL THEN
    IF v_order.razorpay_order_id IS DISTINCT FROM p_razorpay_order_id THEN
      RAISE EXCEPTION 'Billing order already has a different payment reference' USING ERRCODE='22023';
    END IF;
    RETURN true;
  END IF;
  UPDATE public.billing_orders SET razorpay_order_id=p_razorpay_order_id,updated_at=pg_catalog.now()
  WHERE id=p_order_id;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.attach_razorpay_order(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.attach_razorpay_order(uuid,text) TO service_role;

CREATE OR REPLACE FUNCTION public.fail_billing_order(p_order_id uuid,p_failure_code text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_owner_id uuid:=auth.uid(); v_offer_id uuid; v_status text;
BEGIN
  IF v_owner_id IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
  UPDATE public.billing_orders SET status='failed',failure_code=pg_catalog.left(COALESCE(p_failure_code,'PAYMENT_SETUP_FAILED'),80),
    updated_at=pg_catalog.now(),offer_id=offer_id
  WHERE id=p_order_id AND owner_id=v_owner_id AND status='pending'
  RETURNING offer_id INTO v_offer_id;
  IF NOT FOUND THEN RETURN false; END IF;
  IF v_offer_id IS NOT NULL THEN
    UPDATE public.customer_plan_offers SET reserved_count=GREATEST(0,reserved_count-1) WHERE id=v_offer_id;
  END IF;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.fail_billing_order(uuid,text) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.fail_billing_order(uuid,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.complete_billing_order(
  p_razorpay_order_id text,p_razorpay_payment_id text,p_amount_paise bigint,p_currency text
)
RETURNS TABLE(order_id uuid,site_id uuid,template_id text,duration_days integer,paid_amount_inr integer,paid_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE
  v_order public.billing_orders%ROWTYPE;
  v_offer_count integer;
  v_starts_at timestamptz;
  v_expires_at timestamptz;
BEGIN
  IF p_razorpay_order_id IS NULL OR p_razorpay_order_id !~ '^order_[A-Za-z0-9]{8,40}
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
  IF v_order.status<>'pending' OR v_order.razorpay_order_id IS DISTINCT FROM p_razorpay_order_id
    OR v_order.amount_due_inr*100::bigint IS DISTINCT FROM p_amount_paise
    OR v_order.currency IS DISTINCT FROM p_currency THEN
    RAISE EXCEPTION 'Captured payment does not match the pending billing order' USING ERRCODE='22023';
  END IF;

  IF v_order.offer_id IS NOT NULL THEN
    UPDATE public.customer_plan_offers
    SET reserved_count=GREATEST(0,reserved_count-1),redeemed_count=redeemed_count+1
    WHERE id=v_order.offer_id AND reserved_count>0 AND redeemed_count<max_redemptions;
    IF NOT FOUND THEN RAISE EXCEPTION 'Reserved discount offer is no longer valid' USING ERRCODE='P0001'; END IF;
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
    paid_at=pg_catalog.now(),updated_at=pg_catalog.now(),failure_code=NULL
  WHERE id=v_order.id;
  RETURN QUERY SELECT v_order.id,v_order.site_id,v_order.template_id,v_order.duration_days,
    v_order.amount_due_inr,pg_catalog.now();
END;
$$;
REVOKE ALL ON FUNCTION public.complete_billing_order(text,text,bigint,text)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.complete_billing_order(text,text,bigint,text) TO service_role;

CREATE OR REPLACE FUNCTION public.grant_customer_plan_offer(
  p_owner_id uuid,p_site_id uuid,p_template_id text,p_discount_percent integer,
  p_starts_at timestamptz,p_expires_at timestamptz,p_max_redemptions integer
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_id uuid;
BEGIN
  IF p_owner_id IS NULL OR p_discount_percent IS NULL OR p_discount_percent NOT BETWEEN 1 AND 90
    OR p_starts_at IS NULL OR p_expires_at IS NULL OR p_expires_at<=p_starts_at
    OR p_max_redemptions IS NULL OR p_max_redemptions<1
    OR (p_template_id IS NOT NULL AND p_template_id NOT IN(
      'tpl_biostudio_v1','tpl_skillbridge_education_v1','tpl_rentanything_auto_v1')) THEN
    RAISE EXCEPTION 'Invalid personalized offer parameters' USING ERRCODE='22023';
  END IF;
  IF p_site_id IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM public.sites s WHERE s.id=p_site_id AND s.user_id=p_owner_id
      AND (p_template_id IS NULL OR s.template_id=p_template_id)
  ) THEN RAISE EXCEPTION 'Offer website is unavailable' USING ERRCODE='P0002'; END IF;
  INSERT INTO public.customer_plan_offers(owner_id,site_id,template_id,discount_percent,starts_at,expires_at,max_redemptions)
  VALUES(p_owner_id,p_site_id,p_template_id,p_discount_percent,p_starts_at,p_expires_at,p_max_redemptions)
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.grant_customer_plan_offer(uuid,uuid,text,integer,timestamptz,timestamptz,integer)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.grant_customer_plan_offer(uuid,uuid,text,integer,timestamptz,timestamptz,integer)
  TO service_role;

    OR p_razorpay_payment_id IS NULL OR p_razorpay_payment_id !~ '^pay_[A-Za-z0-9]{8,40}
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
  IF v_order.status<>'pending' OR v_order.razorpay_order_id IS DISTINCT FROM p_razorpay_order_id
    OR v_order.amount_due_inr*100::bigint IS DISTINCT FROM p_amount_paise
    OR v_order.currency IS DISTINCT FROM p_currency THEN
    RAISE EXCEPTION 'Captured payment does not match the pending billing order' USING ERRCODE='22023';
  END IF;

  IF v_order.offer_id IS NOT NULL THEN
    UPDATE public.customer_plan_offers
    SET reserved_count=GREATEST(0,reserved_count-1),redeemed_count=redeemed_count+1
    WHERE id=v_order.offer_id AND reserved_count>0 AND redeemed_count<max_redemptions;
    IF NOT FOUND THEN RAISE EXCEPTION 'Reserved discount offer is no longer valid' USING ERRCODE='P0001'; END IF;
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
    paid_at=pg_catalog.now(),updated_at=pg_catalog.now(),failure_code=NULL
  WHERE id=v_order.id;
  RETURN QUERY SELECT v_order.id,v_order.site_id,v_order.template_id,v_order.duration_days,
    v_order.amount_due_inr,pg_catalog.now();
END;
$$;
REVOKE ALL ON FUNCTION public.complete_billing_order(text,text,bigint,text)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.complete_billing_order(text,text,bigint,text) TO service_role;

CREATE OR REPLACE FUNCTION public.grant_customer_plan_offer(
  p_owner_id uuid,p_site_id uuid,p_template_id text,p_discount_percent integer,
  p_starts_at timestamptz,p_expires_at timestamptz,p_max_redemptions integer
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_id uuid;
BEGIN
  IF p_owner_id IS NULL OR p_discount_percent IS NULL OR p_discount_percent NOT BETWEEN 1 AND 90
    OR p_starts_at IS NULL OR p_expires_at IS NULL OR p_expires_at<=p_starts_at
    OR p_max_redemptions IS NULL OR p_max_redemptions<1
    OR (p_template_id IS NOT NULL AND p_template_id NOT IN(
      'tpl_biostudio_v1','tpl_skillbridge_education_v1','tpl_rentanything_auto_v1')) THEN
    RAISE EXCEPTION 'Invalid personalized offer parameters' USING ERRCODE='22023';
  END IF;
  IF p_site_id IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM public.sites s WHERE s.id=p_site_id AND s.user_id=p_owner_id
      AND (p_template_id IS NULL OR s.template_id=p_template_id)
  ) THEN RAISE EXCEPTION 'Offer website is unavailable' USING ERRCODE='P0002'; END IF;
  INSERT INTO public.customer_plan_offers(owner_id,site_id,template_id,discount_percent,starts_at,expires_at,max_redemptions)
  VALUES(p_owner_id,p_site_id,p_template_id,p_discount_percent,p_starts_at,p_expires_at,p_max_redemptions)
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.grant_customer_plan_offer(uuid,uuid,text,integer,timestamptz,timestamptz,integer)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.grant_customer_plan_offer(uuid,uuid,text,integer,timestamptz,timestamptz,integer)
  TO service_role;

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
  IF v_order.status<>'pending' OR v_order.razorpay_order_id IS DISTINCT FROM p_razorpay_order_id
    OR v_order.amount_due_inr*100::bigint IS DISTINCT FROM p_amount_paise
    OR v_order.currency IS DISTINCT FROM p_currency THEN
    RAISE EXCEPTION 'Captured payment does not match the pending billing order' USING ERRCODE='22023';
  END IF;

  IF v_order.offer_id IS NOT NULL THEN
    UPDATE public.customer_plan_offers
    SET reserved_count=GREATEST(0,reserved_count-1),redeemed_count=redeemed_count+1
    WHERE id=v_order.offer_id AND reserved_count>0 AND redeemed_count<max_redemptions;
    IF NOT FOUND THEN RAISE EXCEPTION 'Reserved discount offer is no longer valid' USING ERRCODE='P0001'; END IF;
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
    paid_at=pg_catalog.now(),updated_at=pg_catalog.now(),failure_code=NULL
  WHERE id=v_order.id;
  RETURN QUERY SELECT v_order.id,v_order.site_id,v_order.template_id,v_order.duration_days,
    v_order.amount_due_inr,pg_catalog.now();
END;
$$;
REVOKE ALL ON FUNCTION public.complete_billing_order(text,text,bigint,text)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.complete_billing_order(text,text,bigint,text) TO service_role;

CREATE OR REPLACE FUNCTION public.grant_customer_plan_offer(
  p_owner_id uuid,p_site_id uuid,p_template_id text,p_discount_percent integer,
  p_starts_at timestamptz,p_expires_at timestamptz,p_max_redemptions integer
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_id uuid;
BEGIN
  IF p_owner_id IS NULL OR p_discount_percent IS NULL OR p_discount_percent NOT BETWEEN 1 AND 90
    OR p_starts_at IS NULL OR p_expires_at IS NULL OR p_expires_at<=p_starts_at
    OR p_max_redemptions IS NULL OR p_max_redemptions<1
    OR (p_template_id IS NOT NULL AND p_template_id NOT IN(
      'tpl_biostudio_v1','tpl_skillbridge_education_v1','tpl_rentanything_auto_v1')) THEN
    RAISE EXCEPTION 'Invalid personalized offer parameters' USING ERRCODE='22023';
  END IF;
  IF p_site_id IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM public.sites s WHERE s.id=p_site_id AND s.user_id=p_owner_id
      AND (p_template_id IS NULL OR s.template_id=p_template_id)
  ) THEN RAISE EXCEPTION 'Offer website is unavailable' USING ERRCODE='P0002'; END IF;
  INSERT INTO public.customer_plan_offers(owner_id,site_id,template_id,discount_percent,starts_at,expires_at,max_redemptions)
  VALUES(p_owner_id,p_site_id,p_template_id,p_discount_percent,p_starts_at,p_expires_at,p_max_redemptions)
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.grant_customer_plan_offer(uuid,uuid,text,integer,timestamptz,timestamptz,integer)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.grant_customer_plan_offer(uuid,uuid,text,integer,timestamptz,timestamptz,integer)
  TO service_role;
