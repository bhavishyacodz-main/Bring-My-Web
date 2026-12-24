-- Payment request-key recovery is a read/reconciliation operation, not a new
-- payment mutation. Let the verified owner recover an already-created request
-- after subscription expiry; payment writes still require gym_assert_owner_access.

CREATE OR REPLACE FUNCTION public.gym_get_payment_request_key(
  p_site_id uuid,
  p_fingerprint text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_owner uuid := auth.uid();
  v_key uuid;
BEGIN
  IF v_owner IS NULL OR p_site_id IS NULL
     OR p_fingerprint IS NULL OR p_fingerprint !~ '^[0-9a-f]{64}$'
     OR NOT EXISTS (
       SELECT 1 FROM public.sites site
       WHERE site.id = p_site_id AND site.user_id = v_owner
         AND site.template_id = 'tpl_gym_membership_manager_v1'
     ) THEN
    RAISE EXCEPTION 'Gym payment recovery is unavailable' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_site_id::text || ':' || v_owner::text || ':' || p_fingerprint, 0)
  );

  DELETE FROM public.gym_payment_request_keys request_key
  WHERE request_key.site_id = p_site_id
    AND request_key.owner_id = v_owner
    AND request_key.created_at < pg_catalog.now() - interval '30 days'
    AND NOT EXISTS (
      SELECT 1 FROM public.gym_payments payment
      WHERE payment.site_id = request_key.site_id
        AND payment.owner_id = request_key.owner_id
        AND payment.idempotency_key = request_key.idempotency_key
    );

  INSERT INTO public.gym_payment_request_keys(site_id, owner_id, fingerprint)
  VALUES (p_site_id, v_owner, p_fingerprint)
  ON CONFLICT (site_id, owner_id, fingerprint) DO NOTHING;

  SELECT request_key.idempotency_key INTO v_key
  FROM public.gym_payment_request_keys request_key
  WHERE request_key.site_id = p_site_id
    AND request_key.owner_id = v_owner
    AND request_key.fingerprint = p_fingerprint;

  RETURN v_key;
END;
$function$;

CREATE OR REPLACE FUNCTION public.gym_complete_payment_request(
  p_site_id uuid,
  p_fingerprint text,
  p_idempotency_key uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_owner uuid := auth.uid();
BEGIN
  IF v_owner IS NULL OR p_site_id IS NULL
     OR p_fingerprint IS NULL OR p_fingerprint !~ '^[0-9a-f]{64}$'
     OR p_idempotency_key IS NULL
     OR NOT EXISTS (
       SELECT 1 FROM public.sites site
       WHERE site.id = p_site_id AND site.user_id = v_owner
         AND site.template_id = 'tpl_gym_membership_manager_v1'
     ) THEN
    RAISE EXCEPTION 'Gym payment recovery is unavailable' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.gym_payments payment
    WHERE payment.site_id = p_site_id
      AND payment.owner_id = v_owner
      AND payment.idempotency_key = p_idempotency_key
  ) THEN
    RETURN false;
  END IF;

  DELETE FROM public.gym_payment_request_keys request_key
  WHERE request_key.site_id = p_site_id
    AND request_key.owner_id = v_owner
    AND request_key.fingerprint = p_fingerprint
    AND request_key.idempotency_key = p_idempotency_key;

  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.gym_get_payment_request_key(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.gym_complete_payment_request(uuid, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gym_get_payment_request_key(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.gym_complete_payment_request(uuid, text, uuid) TO authenticated;
