-- Enforce Version 1.0 collection, fleet, enquiry and booking allowances.
-- Monthly limits use a rolling 30-day window. Complimentary trials inherit the
-- template's 7-day feature limits for the 24-hour trial window.

ALTER TABLE public.site_publish_entitlements
  ADD COLUMN traffic_gb_per_30_days integer,
  ADD COLUMN products_or_services_limit integer,
  ADD COLUMN courses_limit integer,
  ADD COLUMN faculty_limit integer,
  ADD COLUMN vehicles_limit integer,
  ADD COLUMN drivers_limit integer,
  ADD COLUMN enquiries_per_30_days integer,
  ADD COLUMN enquiries_mode text,
  ADD COLUMN booking_requests_per_30_days integer,
  ADD COLUMN support_tier text;

ALTER TABLE public.site_publish_entitlements
  DROP CONSTRAINT site_publish_entitlements_storage_plan_check;
ALTER TABLE public.site_publish_entitlements
  ADD CONSTRAINT site_publish_entitlements_commercial_snapshot_check
  CHECK (
    (source='complimentary'
      AND plan_template_id IS NULL AND plan_duration_days IS NULL AND price_paid_inr IS NULL
      AND storage_limit_mb IS NULL AND traffic_gb_per_30_days IS NULL
      AND products_or_services_limit IS NULL AND courses_limit IS NULL AND faculty_limit IS NULL
      AND vehicles_limit IS NULL AND drivers_limit IS NULL AND enquiries_per_30_days IS NULL
      AND enquiries_mode IS NULL AND booking_requests_per_30_days IS NULL AND support_tier IS NULL)
    OR
    (source='payment'
      AND plan_template_id IS NOT NULL AND plan_duration_days IS NOT NULL
      AND plan_duration_days IN (7,30,90,180,365) AND price_paid_inr IS NOT NULL AND price_paid_inr>0
      AND storage_limit_mb IS NOT NULL AND storage_limit_mb>0
      AND traffic_gb_per_30_days IS NOT NULL AND traffic_gb_per_30_days>0
      AND enquiries_mode IS NOT NULL AND enquiries_mode IN ('limited','whatsapp-based')
      AND support_tier IS NOT NULL AND support_tier IN ('standard','priority')
      AND (
        (plan_template_id='tpl_biostudio_v1' AND products_or_services_limit IS NOT NULL
          AND products_or_services_limit=50 AND enquiries_mode='whatsapp-based')
        OR (plan_template_id='tpl_skillbridge_education_v1' AND courses_limit IS NOT NULL AND courses_limit=30
          AND faculty_limit IS NOT NULL AND faculty_limit=20 AND enquiries_per_30_days IS NOT NULL
          AND enquiries_per_30_days=500 AND enquiries_mode='limited')
        OR (plan_template_id='tpl_rentanything_auto_v1' AND vehicles_limit IS NOT NULL AND vehicles_limit=30
          AND drivers_limit IS NOT NULL AND drivers_limit=20 AND enquiries_per_30_days IS NOT NULL
          AND enquiries_per_30_days=1000 AND booking_requests_per_30_days IS NOT NULL
          AND booking_requests_per_30_days=300 AND enquiries_mode='limited')
      ))
  );

CREATE OR REPLACE FUNCTION public.grant_site_publish_plan_entitlement(
  p_site_id uuid,p_owner_id uuid,p_payment_reference text,p_template_id text,
  p_duration_days integer,p_amount_paid_inr integer
)
RETURNS TABLE(entitlement_id uuid,starts_at timestamptz,expires_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE
  v_site_template text;
  v_plan public.commercial_plan_catalog%ROWTYPE;
  v_existing public.site_publish_entitlements%ROWTYPE;
  v_starts_at timestamptz;
  v_expires_at timestamptz;
  v_id uuid;
BEGIN
  IF p_site_id IS NULL OR p_owner_id IS NULL OR p_payment_reference IS NULL
    OR pg_catalog.char_length(p_payment_reference) NOT BETWEEN 1 AND 200
    OR p_template_id IS NULL OR p_duration_days IS NULL OR p_duration_days NOT IN (7,30,90,180,365)
    OR p_amount_paid_inr IS NULL OR p_amount_paid_inr<1 THEN
    RAISE EXCEPTION 'Invalid publishing plan grant parameters' USING ERRCODE='22023';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('publish-payment:'||p_payment_reference,0));
  SELECT s.template_id INTO v_site_template FROM public.sites s
    WHERE s.id=p_site_id AND s.user_id=p_owner_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Website is unavailable' USING ERRCODE='P0002'; END IF;

  SELECT e.* INTO v_existing FROM public.site_publish_entitlements e WHERE e.payment_reference=p_payment_reference;
  IF FOUND THEN
    IF v_existing.site_id IS DISTINCT FROM p_site_id OR v_existing.owner_id IS DISTINCT FROM p_owner_id
      OR v_existing.plan_template_id IS DISTINCT FROM p_template_id
      OR v_existing.plan_duration_days IS DISTINCT FROM p_duration_days
      OR v_existing.price_paid_inr IS DISTINCT FROM p_amount_paid_inr THEN
      RAISE EXCEPTION 'Payment reference is already associated with a different purchase' USING ERRCODE='22023';
    END IF;
    RETURN QUERY SELECT v_existing.id,v_existing.starts_at,v_existing.expires_at; RETURN;
  END IF;
  IF v_site_template IS DISTINCT FROM p_template_id THEN
    RAISE EXCEPTION 'The selected plan does not match this website template' USING ERRCODE='22023';
  END IF;
  SELECT p.* INTO v_plan FROM public.commercial_plan_catalog p
    WHERE p.template_id=p_template_id AND p.duration_days=p_duration_days AND p.is_active;
  IF NOT FOUND THEN RAISE EXCEPTION 'The selected publishing plan is unavailable' USING ERRCODE='22023'; END IF;
  IF p_amount_paid_inr>v_plan.price_inr OR p_amount_paid_inr<pg_catalog.ceil(v_plan.price_inr*0.10)::integer THEN
    RAISE EXCEPTION 'The verified payment amount is outside the permitted plan price range' USING ERRCODE='22023';
  END IF;
  SELECT GREATEST(pg_catalog.now(),
    COALESCE(pg_catalog.max(e.expires_at) FILTER(WHERE e.expires_at>pg_catalog.now()),pg_catalog.now()))
    INTO v_starts_at FROM public.site_publish_entitlements e
    WHERE e.site_id=p_site_id AND e.owner_id=p_owner_id;
  v_expires_at:=v_starts_at+(p_duration_days*interval '1 day');

  INSERT INTO public.site_publish_entitlements(
    site_id,owner_id,source,payment_reference,starts_at,expires_at,
    plan_template_id,plan_duration_days,price_paid_inr,storage_limit_mb,
    traffic_gb_per_30_days,products_or_services_limit,courses_limit,faculty_limit,
    vehicles_limit,drivers_limit,enquiries_per_30_days,enquiries_mode,
    booking_requests_per_30_days,support_tier
  ) VALUES (
    p_site_id,p_owner_id,'payment',p_payment_reference,v_starts_at,v_expires_at,
    p_template_id,p_duration_days,p_amount_paid_inr,v_plan.storage_mb,
    v_plan.traffic_gb_per_30_days,v_plan.products_or_services_limit,v_plan.courses_limit,
    v_plan.faculty_limit,v_plan.vehicles_limit,v_plan.drivers_limit,
    v_plan.enquiries_per_30_days,v_plan.enquiries_mode,v_plan.booking_requests_per_30_days,v_plan.support_tier
  )
  ON CONFLICT(payment_reference) WHERE payment_reference IS NOT NULL DO NOTHING
  RETURNING id INTO v_id;
  IF v_id IS NULL THEN
    SELECT e.* INTO v_existing FROM public.site_publish_entitlements e WHERE e.payment_reference=p_payment_reference;
    IF NOT FOUND OR v_existing.site_id IS DISTINCT FROM p_site_id OR v_existing.owner_id IS DISTINCT FROM p_owner_id
      OR v_existing.plan_template_id IS DISTINCT FROM p_template_id OR v_existing.plan_duration_days IS DISTINCT FROM p_duration_days
      OR v_existing.price_paid_inr IS DISTINCT FROM p_amount_paid_inr THEN
      RAISE EXCEPTION 'Payment reference is already associated with a different purchase' USING ERRCODE='22023';
    END IF;
    RETURN QUERY SELECT v_existing.id,v_existing.starts_at,v_existing.expires_at; RETURN;
  END IF;
  RETURN QUERY SELECT v_id,v_starts_at,v_expires_at;
END;
$$;
REVOKE ALL ON FUNCTION public.grant_site_publish_plan_entitlement(uuid,uuid,text,text,integer,integer)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.grant_site_publish_plan_entitlement(uuid,uuid,text,text,integer,integer)
  TO service_role;

CREATE OR REPLACE FUNCTION public.site_effective_plan_limits(p_site_id uuid)
RETURNS TABLE(template_id text,products_or_services_limit integer,courses_limit integer,
  faculty_limit integer,vehicles_limit integer,drivers_limit integer,
  enquiries_per_30_days integer,enquiries_mode text,booking_requests_per_30_days integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$
  SELECT s.template_id,
    COALESCE(e.products_or_services_limit,p.products_or_services_limit),
    COALESCE(e.courses_limit,p.courses_limit),
    COALESCE(e.faculty_limit,p.faculty_limit),
    COALESCE(e.vehicles_limit,p.vehicles_limit),
    COALESCE(e.drivers_limit,p.drivers_limit),
    COALESCE(e.enquiries_per_30_days,p.enquiries_per_30_days),
    COALESCE(e.enquiries_mode,p.enquiries_mode),
    COALESCE(e.booking_requests_per_30_days,p.booking_requests_per_30_days)
  FROM public.sites s
  JOIN public.site_publish_entitlements e ON e.site_id=s.id AND e.owner_id=s.user_id
    AND e.starts_at<=pg_catalog.now() AND e.expires_at>pg_catalog.now()
  LEFT JOIN public.commercial_plan_catalog p
    ON p.template_id=s.template_id AND p.duration_days=7 AND p.is_active
  WHERE s.id=p_site_id
  ORDER BY e.expires_at DESC LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.site_effective_plan_limits(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.enforce_site_publication_plan_limits()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_limits record; v_count integer;
BEGIN
  SELECT * INTO v_limits FROM public.site_effective_plan_limits(NEW.site_id);
  IF NOT FOUND THEN RAISE EXCEPTION 'PUBLISH_ENTITLEMENT_REQUIRED' USING ERRCODE='P0001'; END IF;
  IF NEW.template_id='tpl_biostudio_v1' THEN
    SELECT COALESCE(pg_catalog.sum(CASE
      WHEN section.value->>'type' IN ('products','services')
        AND pg_catalog.jsonb_typeof(section.value->'props'->'items')='array'
      THEN pg_catalog.jsonb_array_length(section.value->'props'->'items') ELSE 0 END),0)::integer
    INTO v_count FROM pg_catalog.jsonb_array_elements(
      CASE WHEN pg_catalog.jsonb_typeof(NEW.snapshot->'sections')='array' THEN NEW.snapshot->'sections' ELSE '[]'::jsonb END
    ) AS section(value);
    IF v_limits.products_or_services_limit IS NULL OR v_count>v_limits.products_or_services_limit THEN
      RAISE EXCEPTION 'PLAN_PRODUCT_SERVICE_LIMIT_EXCEEDED' USING ERRCODE='P0001';
    END IF;
  ELSIF NEW.template_id='tpl_skillbridge_education_v1' THEN
    SELECT COALESCE(pg_catalog.sum(CASE
      WHEN section.value->>'type'='services' AND pg_catalog.jsonb_typeof(section.value->'props'->'items')='array'
      THEN pg_catalog.jsonb_array_length(section.value->'props'->'items') ELSE 0 END),0)::integer
    INTO v_count FROM pg_catalog.jsonb_array_elements(
      CASE WHEN pg_catalog.jsonb_typeof(NEW.snapshot->'sections')='array' THEN NEW.snapshot->'sections' ELSE '[]'::jsonb END
    ) AS section(value);
    IF v_limits.courses_limit IS NULL OR v_count>v_limits.courses_limit THEN
      RAISE EXCEPTION 'PLAN_COURSE_LIMIT_EXCEEDED' USING ERRCODE='P0001';
    END IF;
    SELECT COALESCE(pg_catalog.sum(CASE
      WHEN section.value->>'type'='portfolio' AND pg_catalog.jsonb_typeof(section.value->'props'->'items')='array'
      THEN pg_catalog.jsonb_array_length(section.value->'props'->'items') ELSE 0 END),0)::integer
    INTO v_count FROM pg_catalog.jsonb_array_elements(
      CASE WHEN pg_catalog.jsonb_typeof(NEW.snapshot->'sections')='array' THEN NEW.snapshot->'sections' ELSE '[]'::jsonb END
    ) AS section(value);
    IF v_limits.faculty_limit IS NULL OR v_count>v_limits.faculty_limit THEN
      RAISE EXCEPTION 'PLAN_FACULTY_LIMIT_EXCEEDED' USING ERRCODE='P0001';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enforce_site_publication_plan_limits() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER site_publications_enforce_plan_limits BEFORE INSERT ON public.site_publications
  FOR EACH ROW EXECUTE FUNCTION public.enforce_site_publication_plan_limits();

CREATE OR REPLACE FUNCTION rental.enforce_resource_plan_limit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_limits record; v_limit integer; v_count integer;
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('rental-resource:'||NEW.site::text||':'||NEW.kind,0));
  SELECT * INTO v_limits FROM public.site_effective_plan_limits(NEW.site);
  IF NOT FOUND OR v_limits.template_id IS DISTINCT FROM 'tpl_rentanything_auto_v1' THEN
    RAISE EXCEPTION 'PUBLISH_ENTITLEMENT_REQUIRED' USING ERRCODE='P0001';
  END IF;
  v_limit:=CASE NEW.kind WHEN 'Car' THEN v_limits.vehicles_limit WHEN 'Driver' THEN v_limits.drivers_limit END;
  IF v_limit IS NULL THEN RAISE EXCEPTION 'RENTAL_RESOURCE_LIMIT_UNAVAILABLE' USING ERRCODE='P0001'; END IF;
  SELECT pg_catalog.count(*)::integer INTO v_count FROM rental.resources r
    WHERE r.site=NEW.site AND r.kind=NEW.kind AND r.id IS DISTINCT FROM NEW.id;
  IF v_count>=v_limit THEN
    RAISE EXCEPTION 'RENTAL_RESOURCE_LIMIT_EXCEEDED' USING ERRCODE='P0001',
      HINT='The active RentAnything plan has reached this resource limit.';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION rental.enforce_resource_plan_limit() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER rental_resources_enforce_plan_limit BEFORE INSERT OR UPDATE OF site,kind ON rental.resources
  FOR EACH ROW EXECUTE FUNCTION rental.enforce_resource_plan_limit();

CREATE OR REPLACE FUNCTION rental.enforce_booking_request_plan_limit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_limits record; v_count integer;
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('rental-bookings:'||NEW.site::text,0));
  SELECT * INTO v_limits FROM public.site_effective_plan_limits(NEW.site);
  IF NOT FOUND OR v_limits.template_id IS DISTINCT FROM 'tpl_rentanything_auto_v1'
    OR v_limits.booking_requests_per_30_days IS NULL THEN
    RAISE EXCEPTION 'PUBLISH_ENTITLEMENT_REQUIRED' USING ERRCODE='P0001';
  END IF;
  NEW.created:=pg_catalog.now();
  SELECT pg_catalog.count(*)::integer INTO v_count FROM rental.trips t
    WHERE t.site=NEW.site AND t.created>=pg_catalog.now()-interval '30 days';
  IF v_count>=v_limits.booking_requests_per_30_days THEN
    RAISE EXCEPTION 'RENTAL_BOOKING_LIMIT_EXCEEDED' USING ERRCODE='P0001',
      HINT='The active RentAnything plan has reached its 30-day booking request allowance.';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION rental.enforce_booking_request_plan_limit() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER rental_trips_enforce_booking_limit BEFORE INSERT ON rental.trips
  FOR EACH ROW EXECUTE FUNCTION rental.enforce_booking_request_plan_limit();

CREATE OR REPLACE FUNCTION public.enforce_site_enquiry_plan_limit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_limits record; v_count integer;
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('site-enquiries:'||NEW.site_id::text,0));
  NEW.created_at:=pg_catalog.now();
  IF NOT EXISTS(SELECT 1 FROM public.sites s WHERE s.id=NEW.site_id AND s.user_id=NEW.owner_id) THEN
    RAISE EXCEPTION 'Website is unavailable' USING ERRCODE='P0002';
  END IF;
  SELECT * INTO v_limits FROM public.site_effective_plan_limits(NEW.site_id);
  IF NOT FOUND THEN RAISE EXCEPTION 'PUBLISH_ENTITLEMENT_REQUIRED' USING ERRCODE='P0001'; END IF;
  IF v_limits.enquiries_mode='whatsapp-based' THEN RETURN NEW; END IF;
  IF v_limits.enquiries_mode IS DISTINCT FROM 'limited' OR v_limits.enquiries_per_30_days IS NULL THEN
    RAISE EXCEPTION 'SITE_ENQUIRY_LIMIT_UNAVAILABLE' USING ERRCODE='P0001';
  END IF;
  SELECT pg_catalog.count(*)::integer INTO v_count FROM public.site_enquiries e
    WHERE e.site_id=NEW.site_id AND e.created_at>=pg_catalog.now()-interval '30 days';
  IF v_count>=v_limits.enquiries_per_30_days THEN
    RAISE EXCEPTION 'SITE_ENQUIRY_LIMIT_EXCEEDED' USING ERRCODE='P0001',
      HINT='The active publishing plan has reached its 30-day enquiry allowance.';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enforce_site_enquiry_plan_limit() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER site_enquiries_enforce_plan_limit BEFORE INSERT ON public.site_enquiries
  FOR EACH ROW EXECUTE FUNCTION public.enforce_site_enquiry_plan_limit();

CREATE INDEX IF NOT EXISTS site_enquiries_site_created_idx ON public.site_enquiries(site_id,created_at DESC);
CREATE INDEX IF NOT EXISTS rental_trips_site_created_idx ON rental.trips(site,created DESC);
