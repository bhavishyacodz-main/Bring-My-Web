-- Version 1.0 commercial policy: one owner-approved complimentary trial per customer account.
-- The first-publication auto-trial is removed. Draft creation and editing remain free;
-- publishing requires an owner-granted trial or a verified paid entitlement.

DROP INDEX IF EXISTS public.site_publish_entitlements_one_complimentary_per_site;

-- Consolidate any previously staged per-site complimentary windows to one per owner.
-- Keep the earliest-created window so the account does not gain extra trial time.
WITH ranked AS (
  SELECT id,
    pg_catalog.row_number() OVER (PARTITION BY owner_id ORDER BY created_at, id) AS position
  FROM public.site_publish_entitlements
  WHERE source = 'complimentary'
)
DELETE FROM public.site_publish_entitlements e
USING ranked r
WHERE e.id = r.id AND r.position > 1;

CREATE UNIQUE INDEX site_publish_entitlements_one_complimentary_per_account
  ON public.site_publish_entitlements (owner_id)
  WHERE source = 'complimentary';

CREATE OR REPLACE FUNCTION public.enforce_site_publication_entitlement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_owner_id uuid;
BEGIN
  SELECT s.user_id INTO v_owner_id
  FROM public.sites s
  WHERE s.id = NEW.site_id
  FOR UPDATE;
  IF NOT FOUND OR v_owner_id IS DISTINCT FROM NEW.created_by THEN
    RAISE EXCEPTION 'Website is unavailable' USING ERRCODE = 'P0002';
  END IF;

  IF NOT public.is_site_publication_entitled(NEW.site_id) THEN
    RAISE EXCEPTION 'PUBLISH_ENTITLEMENT_REQUIRED'
      USING ERRCODE = 'P0001',
            HINT = 'An owner-approved trial or paid publishing plan is required.';
  END IF;
  RETURN NEW;
END;
$$;

-- This function is deliberately service-role-only. The private owner console
-- must authorize the trial before calling it; no customer-facing endpoint may
-- expose this function directly.
CREATE OR REPLACE FUNCTION public.grant_customer_complimentary_trial(
  p_owner_id uuid,
  p_site_id uuid
)
RETURNS TABLE (entitlement_id uuid, starts_at timestamptz, expires_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_site_owner uuid;
  v_existing public.site_publish_entitlements%ROWTYPE;
  v_id uuid;
  v_starts_at timestamptz := pg_catalog.now();
  v_expires_at timestamptz := pg_catalog.now() + interval '24 hours';
BEGIN
  IF p_owner_id IS NULL OR p_site_id IS NULL THEN
    RAISE EXCEPTION 'Trial owner and website are required' USING ERRCODE = '22023';
  END IF;

  SELECT s.user_id INTO v_site_owner
  FROM public.sites s
  WHERE s.id = p_site_id
  FOR UPDATE;
  IF NOT FOUND OR v_site_owner IS DISTINCT FROM p_owner_id THEN
    RAISE EXCEPTION 'Website is unavailable' USING ERRCODE = 'P0002';
  END IF;

  SELECT e.* INTO v_existing
  FROM public.site_publish_entitlements e
  WHERE e.owner_id = p_owner_id AND e.source = 'complimentary';
  IF FOUND THEN
    RAISE EXCEPTION 'The customer account has already used its complimentary trial'
      USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.site_publish_entitlements (
    site_id, owner_id, source, starts_at, expires_at
  ) VALUES (
    p_site_id, p_owner_id, 'complimentary', v_starts_at, v_expires_at
  )
  ON CONFLICT (owner_id) WHERE source = 'complimentary' DO NOTHING
  RETURNING id INTO v_id;

  IF v_id IS NULL THEN
    RAISE EXCEPTION 'The customer account has already used its complimentary trial'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN QUERY SELECT v_id, v_starts_at, v_expires_at;
END;
$$;

REVOKE ALL ON FUNCTION public.grant_customer_complimentary_trial(uuid, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_customer_complimentary_trial(uuid, uuid)
  TO service_role;
