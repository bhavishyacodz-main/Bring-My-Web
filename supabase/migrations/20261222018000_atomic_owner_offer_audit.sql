-- Keep owner-created offer grants and their audit records in one transaction.
-- A failed audit insert must never leave a live, unaudited customer offer.

CREATE OR REPLACE FUNCTION public.owner_grant_customer_plan_offer(
  p_actor_id uuid,
  p_owner_id uuid,
  p_site_id uuid,
  p_template_id text,
  p_is_fixed_price boolean,
  p_value integer,
  p_starts_at timestamptz,
  p_expires_at timestamptz,
  p_max_redemptions integer,
  p_reason text
)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE
  v_offer_id uuid;
  v_kind text;
BEGIN
  IF p_actor_id IS NULL OR p_owner_id IS NULL OR p_template_id IS NULL
    OR p_is_fixed_price IS NULL OR p_value IS NULL
    OR p_starts_at IS NULL OR p_expires_at IS NULL OR p_expires_at<=p_starts_at
    OR p_max_redemptions IS NULL OR p_max_redemptions NOT BETWEEN 1 AND 10000
    OR p_reason IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_reason)) NOT BETWEEN 10 AND 1000 THEN
    RAISE EXCEPTION 'Invalid owner offer grant parameters' USING ERRCODE='22023';
  END IF;

  IF p_is_fixed_price THEN
    IF p_value NOT BETWEEN 1 AND 10000000 THEN
      RAISE EXCEPTION 'Invalid fixed offer price' USING ERRCODE='22023';
    END IF;
    v_offer_id := public.grant_customer_fixed_price_offer(
      p_owner_id,p_site_id,p_template_id,p_value,p_starts_at,p_expires_at,p_max_redemptions
    );
    v_kind := 'fixed';
  ELSE
    IF p_value NOT BETWEEN 1 AND 90 THEN
      RAISE EXCEPTION 'Invalid percentage offer' USING ERRCODE='22023';
    END IF;
    v_offer_id := public.grant_customer_plan_offer(
      p_owner_id,p_site_id,p_template_id,p_value,p_starts_at,p_expires_at,p_max_redemptions
    );
    v_kind := 'percent';
  END IF;

  INSERT INTO public.owner_audit_logs(
    actor_id,action,target_type,target_id,reason,metadata
  ) VALUES (
    p_actor_id,'customer_offer.granted','customer_plan_offer',v_offer_id::text,
    pg_catalog.btrim(p_reason),
    pg_catalog.jsonb_build_object(
      'owner_id',p_owner_id,'site_id',p_site_id,'template_id',p_template_id,
      'kind',v_kind,'value',p_value,'max_redemptions',p_max_redemptions
    )
  );
  RETURN v_offer_id;
END;
$$;

REVOKE ALL ON FUNCTION public.owner_grant_customer_plan_offer(
  uuid,uuid,uuid,text,boolean,integer,timestamptz,timestamptz,integer,text
) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.owner_grant_customer_plan_offer(
  uuid,uuid,uuid,text,boolean,integer,timestamptz,timestamptz,integer,text
) TO service_role;
