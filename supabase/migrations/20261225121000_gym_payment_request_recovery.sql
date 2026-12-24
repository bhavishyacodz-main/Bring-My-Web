-- Persist payment request keys server-side so an interrupted browser session can
-- recover the same idempotency key from the stable request fingerprint.
CREATE TABLE IF NOT EXISTS public.gym_payment_request_keys (
  site_id uuid NOT NULL REFERENCES public.sites(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  fingerprint text NOT NULL CHECK (fingerprint ~ '^[0-9a-f]{64}$'),
  idempotency_key uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  PRIMARY KEY (site_id, owner_id, fingerprint),
  UNIQUE (site_id, owner_id, idempotency_key)
);

ALTER TABLE public.gym_payment_request_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.gym_payment_request_keys FROM PUBLIC, anon, authenticated;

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
  v_owner uuid;
  v_key uuid;
BEGIN
  IF p_fingerprint IS NULL OR p_fingerprint !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Invalid payment request fingerprint' USING ERRCODE = '22023';
  END IF;

  v_owner := public.gym_assert_owner_access(p_site_id);
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_site_id::text || ':' || v_owner::text || ':' || p_fingerprint, 0)
  );

  -- Remove abandoned keys after 30 days, but never discard a key that belongs
  -- to a recorded payment whose response may still need recovery.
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

  SELECT idempotency_key INTO v_key
  FROM public.gym_payment_request_keys
  WHERE site_id = p_site_id AND owner_id = v_owner AND fingerprint = p_fingerprint;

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
  v_owner uuid;
  v_deleted integer;
BEGIN
  IF p_fingerprint IS NULL OR p_fingerprint !~ '^[0-9a-f]{64}$'
     OR p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'Invalid payment request completion details' USING ERRCODE = '22023';
  END IF;

  v_owner := public.gym_assert_owner_access(p_site_id);

  IF NOT EXISTS (
    SELECT 1 FROM public.gym_payments payment
    WHERE payment.site_id = p_site_id
      AND payment.owner_id = v_owner
      AND payment.idempotency_key = p_idempotency_key
  ) THEN
    RETURN false;
  END IF;

  DELETE FROM public.gym_payment_request_keys
  WHERE site_id = p_site_id
    AND owner_id = v_owner
    AND fingerprint = p_fingerprint
    AND idempotency_key = p_idempotency_key;

  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted = 1;
END;
$function$;

REVOKE ALL ON FUNCTION public.gym_get_payment_request_key(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.gym_complete_payment_request(uuid, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gym_get_payment_request_key(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.gym_complete_payment_request(uuid, text, uuid) TO authenticated;
