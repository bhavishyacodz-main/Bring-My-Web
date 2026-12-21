-- Immutable pricing snapshots and auditable owner price changes.
-- Billing orders already copy price and resource limits at creation. This table
-- adds durable version history so future pricing edits cannot rewrite history.

CREATE TABLE public.commercial_plan_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id text NOT NULL,
  duration_days integer NOT NULL,
  version_number integer NOT NULL,
  snapshot jsonb NOT NULL,
  changed_by uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
  change_reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT commercial_plan_versions_duration_check CHECK(duration_days IN(7,30,90,180,365)),
  CONSTRAINT commercial_plan_versions_number_check CHECK(version_number>0),
  CONSTRAINT commercial_plan_versions_snapshot_check CHECK(
    pg_catalog.jsonb_typeof(snapshot)='object'
    AND (snapshot->>'price_inr') ~ '^[1-9][0-9]*$'
    AND (snapshot->>'storage_mb') ~ '^[1-9][0-9]*$'
    AND (snapshot->>'traffic_gb_per_30_days') ~ '^[1-9][0-9]*$'
  ),
  CONSTRAINT commercial_plan_versions_reason_check CHECK(pg_catalog.char_length(pg_catalog.btrim(change_reason)) BETWEEN 10 AND 1000),
  CONSTRAINT commercial_plan_versions_unique UNIQUE(template_id,duration_days,version_number)
);
CREATE INDEX commercial_plan_versions_lookup_idx
  ON public.commercial_plan_versions(template_id,duration_days,version_number DESC);
ALTER TABLE public.commercial_plan_versions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.commercial_plan_versions FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON public.commercial_plan_versions TO service_role;

INSERT INTO public.commercial_plan_versions(
  template_id,duration_days,version_number,snapshot,change_reason
)
SELECT p.template_id,p.duration_days,1,
  pg_catalog.jsonb_build_object(
    'price_inr',p.price_inr,'storage_mb',p.storage_mb,
    'traffic_gb_per_30_days',p.traffic_gb_per_30_days,
    'products_or_services_limit',p.products_or_services_limit,
    'courses_limit',p.courses_limit,'faculty_limit',p.faculty_limit,
    'vehicles_limit',p.vehicles_limit,'drivers_limit',p.drivers_limit,
    'enquiries_per_30_days',p.enquiries_per_30_days,'enquiries_mode',p.enquiries_mode,
    'booking_requests_per_30_days',p.booking_requests_per_30_days,
    'support_tier',p.support_tier,'is_active',p.is_active
  ),
  'Initial Commercial System 1.0 catalogue snapshot'
FROM public.commercial_plan_catalog p
ON CONFLICT(template_id,duration_days,version_number) DO NOTHING;

CREATE TABLE public.owner_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  action text NOT NULL,
  target_type text NOT NULL,
  target_id text NOT NULL,
  reason text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT owner_audit_action_check CHECK(pg_catalog.char_length(action) BETWEEN 3 AND 100),
  CONSTRAINT owner_audit_target_type_check CHECK(pg_catalog.char_length(target_type) BETWEEN 2 AND 80),
  CONSTRAINT owner_audit_target_id_check CHECK(pg_catalog.char_length(target_id) BETWEEN 1 AND 200),
  CONSTRAINT owner_audit_reason_check CHECK(pg_catalog.char_length(pg_catalog.btrim(reason)) BETWEEN 10 AND 1000),
  CONSTRAINT owner_audit_metadata_check CHECK(pg_catalog.jsonb_typeof(metadata)='object')
);
CREATE INDEX owner_audit_logs_created_idx ON public.owner_audit_logs(created_at DESC);
CREATE INDEX owner_audit_logs_actor_idx ON public.owner_audit_logs(actor_id,created_at DESC);
ALTER TABLE public.owner_audit_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.owner_audit_logs FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON public.owner_audit_logs TO service_role;

CREATE OR REPLACE FUNCTION public.owner_update_commercial_plan_price(
  p_actor_id uuid,p_template_id text,p_duration_days integer,p_price_inr integer,p_reason text
)
RETURNS TABLE(version_id uuid,version_number integer,previous_price_inr integer,new_price_inr integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE
  v_plan public.commercial_plan_catalog%ROWTYPE;
  v_version integer;
  v_version_id uuid;
BEGIN
  IF p_actor_id IS NULL OR p_template_id IS NULL OR p_duration_days NOT IN(7,30,90,180,365)
    OR p_price_inr IS NULL OR p_price_inr NOT BETWEEN 1 AND 10000000
    OR p_reason IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_reason)) NOT BETWEEN 10 AND 1000 THEN
    RAISE EXCEPTION 'Invalid commercial price change' USING ERRCODE='22023';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('commercial-price:'||p_template_id||':'||p_duration_days,0)
  );
  SELECT p.* INTO v_plan FROM public.commercial_plan_catalog p
  WHERE p.template_id=p_template_id AND p.duration_days=p_duration_days FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Commercial plan is unavailable' USING ERRCODE='P0002'; END IF;
  IF v_plan.price_inr=p_price_inr THEN
    RAISE EXCEPTION 'The new price is unchanged' USING ERRCODE='22023';
  END IF;
  SELECT COALESCE(pg_catalog.max(v.version_number),1)+1 INTO v_version
  FROM public.commercial_plan_versions v
  WHERE v.template_id=p_template_id AND v.duration_days=p_duration_days;

  UPDATE public.commercial_plan_catalog SET price_inr=p_price_inr,updated_at=pg_catalog.now()
  WHERE template_id=p_template_id AND duration_days=p_duration_days;

  INSERT INTO public.commercial_plan_versions(
    template_id,duration_days,version_number,snapshot,changed_by,change_reason
  ) VALUES(
    p_template_id,p_duration_days,v_version,
    pg_catalog.jsonb_build_object(
      'price_inr',p_price_inr,'storage_mb',v_plan.storage_mb,
      'traffic_gb_per_30_days',v_plan.traffic_gb_per_30_days,
      'products_or_services_limit',v_plan.products_or_services_limit,
      'courses_limit',v_plan.courses_limit,'faculty_limit',v_plan.faculty_limit,
      'vehicles_limit',v_plan.vehicles_limit,'drivers_limit',v_plan.drivers_limit,
      'enquiries_per_30_days',v_plan.enquiries_per_30_days,'enquiries_mode',v_plan.enquiries_mode,
      'booking_requests_per_30_days',v_plan.booking_requests_per_30_days,
      'support_tier',v_plan.support_tier,'is_active',v_plan.is_active
    ),p_actor_id,pg_catalog.btrim(p_reason)
  ) RETURNING id INTO v_version_id;

  INSERT INTO public.owner_audit_logs(actor_id,action,target_type,target_id,reason,metadata)
  VALUES(p_actor_id,'commercial_plan.price_updated','commercial_plan',
    p_template_id||':'||p_duration_days,pg_catalog.btrim(p_reason),
    pg_catalog.jsonb_build_object('previous_price_inr',v_plan.price_inr,
      'new_price_inr',p_price_inr,'version_number',v_version));

  RETURN QUERY SELECT v_version_id,v_version,v_plan.price_inr,p_price_inr;
END;
$$;
REVOKE ALL ON FUNCTION public.owner_update_commercial_plan_price(uuid,text,integer,integer,text)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.owner_update_commercial_plan_price(uuid,text,integer,integer,text)
  TO service_role;
