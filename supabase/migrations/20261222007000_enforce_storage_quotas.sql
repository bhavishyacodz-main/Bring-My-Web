-- Enforce free-account and paid-website media storage quotas.
-- Paid entitlements snapshot the selected template, duration, price and storage cap.
ALTER TABLE public.site_publish_entitlements
  ADD COLUMN plan_template_id text,
  ADD COLUMN plan_duration_days integer,
  ADD COLUMN price_paid_inr integer,
  ADD COLUMN storage_limit_mb integer;
ALTER TABLE public.site_publish_entitlements
  ADD CONSTRAINT site_publish_entitlements_storage_plan_check
  CHECK (
    (source='complimentary' AND plan_template_id IS NULL AND plan_duration_days IS NULL AND price_paid_inr IS NULL AND storage_limit_mb IS NULL)
    OR
    (source='payment' AND plan_template_id IS NOT NULL AND plan_duration_days IS NOT NULL
      AND plan_duration_days IN (7,30,90,180,365) AND price_paid_inr IS NOT NULL AND price_paid_inr>0
      AND storage_limit_mb IS NOT NULL AND storage_limit_mb>0)
  );
CREATE INDEX site_publish_entitlements_active_plan_idx
  ON public.site_publish_entitlements(site_id,expires_at DESC)
  WHERE source='payment' AND storage_limit_mb IS NOT NULL;

REVOKE ALL ON FUNCTION public.grant_site_publish_entitlement(uuid,uuid,text,integer)
  FROM PUBLIC,anon,authenticated,service_role;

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
    plan_template_id,plan_duration_days,price_paid_inr,storage_limit_mb
  ) VALUES (
    p_site_id,p_owner_id,'payment',p_payment_reference,v_starts_at,v_expires_at,
    p_template_id,p_duration_days,p_amount_paid_inr,v_plan.storage_mb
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
GRANT EXECUTE ON FUNCTION public.grant_site_publish_plan_entitlement(uuid,uuid,text,text,integer,integer) TO service_role;

CREATE OR REPLACE FUNCTION public.create_site_asset_metadata(
  p_asset_id uuid,p_site_id uuid,p_object_path text,p_mime_type text,p_byte_size bigint,p_alt_text text
)
RETURNS TABLE(id uuid,site_id uuid,bucket_id text,object_path text,mime_type text,byte_size bigint,alt_text text,created_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE
  v_user_id uuid:=auth.uid();
  v_extension text;
  v_limit_bytes bigint;
  v_used_bytes bigint;
  v_paid_plan_id uuid;
BEGIN
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
  IF p_asset_id IS NULL OR p_site_id IS NULL OR p_byte_size IS NULL OR p_byte_size<1 OR p_byte_size>3145728
    OR p_alt_text IS NULL OR pg_catalog.char_length(p_alt_text)>500
    OR p_mime_type NOT IN('image/jpeg','image/png','image/webp','image/avif') THEN
    RAISE EXCEPTION 'Invalid image metadata' USING ERRCODE='22023';
  END IF;
  v_extension:=CASE p_mime_type WHEN 'image/jpeg' THEN 'jpg' WHEN 'image/png' THEN 'png'
    WHEN 'image/webp' THEN 'webp' WHEN 'image/avif' THEN 'avif' END;
  IF p_object_path IS DISTINCT FROM p_site_id::text||'/'||p_asset_id::text||'/image.'||v_extension THEN
    RAISE EXCEPTION 'Invalid image object path' USING ERRCODE='22023';
  END IF;
  PERFORM 1 FROM public.sites s WHERE s.id=p_site_id AND s.user_id=v_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Website is unavailable' USING ERRCODE='P0002'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('site-storage:'||v_user_id::text,0));

  SELECT e.id,e.storage_limit_mb::bigint*1024*1024 INTO v_paid_plan_id,v_limit_bytes
  FROM public.site_publish_entitlements e
  WHERE e.site_id=p_site_id AND e.owner_id=v_user_id AND e.source='payment'
    AND e.starts_at<=pg_catalog.now() AND e.expires_at>pg_catalog.now() AND e.storage_limit_mb IS NOT NULL
  ORDER BY e.expires_at DESC LIMIT 1;

  IF v_paid_plan_id IS NOT NULL THEN
    SELECT COALESCE(pg_catalog.sum(a.byte_size),0)::bigint INTO v_used_bytes
      FROM public.site_assets a WHERE a.site_id=p_site_id AND a.owner_id=v_user_id;
    IF v_used_bytes+p_byte_size>v_limit_bytes THEN
      RAISE EXCEPTION 'SITE_STORAGE_LIMIT_EXCEEDED' USING ERRCODE='P0001',
        HINT='This website has reached the storage allowance for its active publishing plan.';
    END IF;
  ELSE
    SELECT COALESCE(pg_catalog.sum(a.byte_size),0)::bigint INTO v_used_bytes
    FROM public.site_assets a JOIN public.sites s ON s.id=a.site_id AND s.user_id=v_user_id
    WHERE a.owner_id=v_user_id AND NOT EXISTS(
      SELECT 1 FROM public.site_publish_entitlements e WHERE e.site_id=a.site_id AND e.owner_id=v_user_id
        AND e.source='payment' AND e.starts_at<=pg_catalog.now() AND e.expires_at>pg_catalog.now()
        AND e.storage_limit_mb IS NOT NULL
    );
    IF v_used_bytes+p_byte_size>50*1024*1024 THEN
      RAISE EXCEPTION 'FREE_ACCOUNT_STORAGE_LIMIT_EXCEEDED' USING ERRCODE='P0001',
        HINT='Free accounts share 50 MiB of draft media storage across non-paid websites.';
    END IF;
  END IF;
  RETURN QUERY INSERT INTO public.site_assets(id,site_id,owner_id,bucket_id,object_path,mime_type,byte_size,alt_text)
    VALUES(p_asset_id,p_site_id,v_user_id,'site-media',p_object_path,p_mime_type,p_byte_size,p_alt_text)
    RETURNING site_assets.id,site_assets.site_id,site_assets.bucket_id,site_assets.object_path,
      site_assets.mime_type,site_assets.byte_size,site_assets.alt_text,site_assets.created_at;
END;
$$;
REVOKE ALL ON FUNCTION public.create_site_asset_metadata(uuid,uuid,text,text,bigint,text) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.create_site_asset_metadata(uuid,uuid,text,text,bigint,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_site_storage_usage(p_site_id uuid)
RETURNS TABLE(scope text,used_bytes bigint,limit_bytes bigint,plan_template_id text,plan_duration_days integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$
DECLARE
  v_user_id uuid:=auth.uid();
  v_entitlement public.site_publish_entitlements%ROWTYPE;
  v_used_bytes bigint;
BEGIN
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.sites s WHERE s.id=p_site_id AND s.user_id=v_user_id) THEN
    RAISE EXCEPTION 'Website is unavailable' USING ERRCODE='P0002';
  END IF;
  SELECT e.* INTO v_entitlement FROM public.site_publish_entitlements e
    WHERE e.site_id=p_site_id AND e.owner_id=v_user_id AND e.source='payment'
      AND e.starts_at<=pg_catalog.now() AND e.expires_at>pg_catalog.now() AND e.storage_limit_mb IS NOT NULL
    ORDER BY e.expires_at DESC LIMIT 1;
  IF FOUND THEN
    SELECT COALESCE(pg_catalog.sum(a.byte_size),0)::bigint INTO v_used_bytes
      FROM public.site_assets a WHERE a.site_id=p_site_id AND a.owner_id=v_user_id;
    RETURN QUERY SELECT 'website'::text,v_used_bytes,v_entitlement.storage_limit_mb::bigint*1024*1024,
      v_entitlement.plan_template_id,v_entitlement.plan_duration_days;
  ELSE
    SELECT COALESCE(pg_catalog.sum(a.byte_size),0)::bigint INTO v_used_bytes
    FROM public.site_assets a JOIN public.sites s ON s.id=a.site_id AND s.user_id=v_user_id
    WHERE a.owner_id=v_user_id AND NOT EXISTS(
      SELECT 1 FROM public.site_publish_entitlements e WHERE e.site_id=a.site_id AND e.owner_id=v_user_id
        AND e.source='payment' AND e.starts_at<=pg_catalog.now() AND e.expires_at>pg_catalog.now()
        AND e.storage_limit_mb IS NOT NULL
    );
    RETURN QUERY SELECT 'account'::text,v_used_bytes,(50*1024*1024)::bigint,NULL::text,NULL::integer;
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.get_site_storage_usage(uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.get_site_storage_usage(uuid) TO authenticated;
