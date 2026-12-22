-- Make owner-approved complimentary access and its audit record atomic.
CREATE OR REPLACE FUNCTION public.owner_grant_customer_complimentary_trial(
  p_actor_id uuid,
  p_owner_id uuid,
  p_site_id uuid,
  p_reason text
)
RETURNS TABLE(entitlement_id uuid, starts_at timestamptz, expires_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE
  v_grant record;
BEGIN
  IF p_actor_id IS NULL OR p_owner_id IS NULL OR p_site_id IS NULL
    OR p_reason IS NULL
    OR pg_catalog.char_length(pg_catalog.btrim(p_reason)) NOT BETWEEN 10 AND 1000 THEN
    RAISE EXCEPTION 'Valid owner, customer, website and approval reason are required' USING ERRCODE='22023';
  END IF;
  SELECT g.entitlement_id,g.starts_at,g.expires_at INTO v_grant
  FROM public.grant_customer_complimentary_trial(p_owner_id,p_site_id) g;
  INSERT INTO public.owner_audit_logs(actor_id,action,target_type,target_id,reason,metadata)
  VALUES(
    p_actor_id,'customer_trial.granted','site_publish_entitlement',v_grant.entitlement_id::text,
    pg_catalog.btrim(p_reason),
    pg_catalog.jsonb_build_object('owner_id',p_owner_id,'site_id',p_site_id,'duration_hours',24)
  );
  RETURN QUERY SELECT v_grant.entitlement_id,v_grant.starts_at,v_grant.expires_at;
END;
$$;
REVOKE ALL ON FUNCTION public.owner_grant_customer_complimentary_trial(uuid,uuid,uuid,text)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.owner_grant_customer_complimentary_trial(uuid,uuid,uuid,text)
  TO service_role;
