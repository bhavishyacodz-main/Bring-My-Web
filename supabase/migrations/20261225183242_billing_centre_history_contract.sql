-- Billing Centre history contracts: preserve purchase/trial identity, provider mode,
-- and retrieve a customer's entitlement snapshots in one authenticated RPC.
ALTER TABLE public.billing_orders
  ADD COLUMN IF NOT EXISTS site_name_snapshot text;
UPDATE public.billing_orders b
SET site_name_snapshot=s.name
FROM public.sites s
WHERE s.id=b.site_id AND (b.site_name_snapshot IS NULL OR pg_catalog.btrim(b.site_name_snapshot)='');
UPDATE public.billing_orders
SET site_name_snapshot='Website'
WHERE site_name_snapshot IS NULL OR pg_catalog.btrim(site_name_snapshot)='';
ALTER TABLE public.billing_orders
  ALTER COLUMN site_name_snapshot SET NOT NULL;
ALTER TABLE public.billing_orders
  ADD COLUMN IF NOT EXISTS site_name_snapshot_source text NOT NULL DEFAULT 'migration_backfill';
ALTER TABLE public.billing_orders
  DROP CONSTRAINT IF EXISTS billing_orders_site_name_snapshot_source_check;
ALTER TABLE public.billing_orders
  ADD CONSTRAINT billing_orders_site_name_snapshot_source_check
  CHECK(site_name_snapshot_source IN ('purchase','migration_backfill'));

CREATE OR REPLACE FUNCTION public.capture_billing_order_site_name()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=''
AS $function$
DECLARE v_name text;
BEGIN
  SELECT s.name INTO v_name
  FROM public.sites s
  WHERE s.id=NEW.site_id AND s.user_id=NEW.owner_id;
  IF v_name IS NULL THEN
    RAISE EXCEPTION 'Website is unavailable for this billing order' USING ERRCODE='P0002';
  END IF;
  NEW.site_name_snapshot:=v_name;
  NEW.site_name_snapshot_source:='purchase';
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.capture_billing_order_site_name() FROM PUBLIC,anon,authenticated,service_role;
DROP TRIGGER IF EXISTS billing_orders_capture_site_name ON public.billing_orders;
CREATE TRIGGER billing_orders_capture_site_name
BEFORE INSERT ON public.billing_orders
FOR EACH ROW EXECUTE FUNCTION public.capture_billing_order_site_name();

CREATE OR REPLACE FUNCTION public.prevent_billing_order_site_identity_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path=''
AS $function$
BEGIN
  IF NEW.site_name_snapshot IS DISTINCT FROM OLD.site_name_snapshot
    OR NEW.site_name_snapshot_source IS DISTINCT FROM OLD.site_name_snapshot_source THEN
    RAISE EXCEPTION 'Billing purchase website identity is immutable' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.prevent_billing_order_site_identity_mutation() FROM PUBLIC,anon,authenticated,service_role;
DROP TRIGGER IF EXISTS billing_orders_site_identity_immutable ON public.billing_orders;
CREATE TRIGGER billing_orders_site_identity_immutable
BEFORE UPDATE OF site_name_snapshot,site_name_snapshot_source ON public.billing_orders
FOR EACH ROW EXECUTE FUNCTION public.prevent_billing_order_site_identity_mutation();

ALTER TABLE public.billing_payment_attempts
  ADD COLUMN IF NOT EXISTS provider_mode text NOT NULL DEFAULT 'unknown';
ALTER TABLE public.billing_payment_attempts
  DROP CONSTRAINT IF EXISTS billing_payment_attempts_provider_mode_check;
ALTER TABLE public.billing_payment_attempts
  ADD CONSTRAINT billing_payment_attempts_provider_mode_check
  CHECK(provider_mode IN ('test','live','unknown'));

ALTER TABLE public.site_template_trial_redemptions
  ADD COLUMN IF NOT EXISTS site_name_snapshot text;
-- Disable the existing immutability trigger only for this one-time backfill.
ALTER TABLE public.site_template_trial_redemptions
  DISABLE TRIGGER site_template_trial_redemptions_immutable;
UPDATE public.site_template_trial_redemptions t
SET site_name_snapshot=s.name
FROM public.sites s
WHERE s.id=t.site_id AND s.user_id=t.owner_id
  AND (t.site_name_snapshot IS NULL OR pg_catalog.btrim(t.site_name_snapshot)='');
UPDATE public.site_template_trial_redemptions
SET site_name_snapshot='Website (may have been deleted)'
WHERE site_name_snapshot IS NULL OR pg_catalog.btrim(site_name_snapshot)='';
ALTER TABLE public.site_template_trial_redemptions
  ALTER COLUMN site_name_snapshot SET NOT NULL;
ALTER TABLE public.site_template_trial_redemptions
  ADD COLUMN IF NOT EXISTS site_name_snapshot_source text NOT NULL DEFAULT 'migration_backfill';
UPDATE public.site_template_trial_redemptions
SET site_name_snapshot_source='deleted_fallback'
WHERE site_name_snapshot='Website (may have been deleted)';
ALTER TABLE public.site_template_trial_redemptions
  DROP CONSTRAINT IF EXISTS site_template_trial_redemptions_site_name_snapshot_source_check;
ALTER TABLE public.site_template_trial_redemptions
  ADD CONSTRAINT site_template_trial_redemptions_site_name_snapshot_source_check
  CHECK(site_name_snapshot_source IN ('trial_activation','migration_backfill','deleted_fallback'));
ALTER TABLE public.site_template_trial_redemptions
  ENABLE TRIGGER site_template_trial_redemptions_immutable;

CREATE OR REPLACE FUNCTION public.capture_trial_site_name()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=''
AS $function$
DECLARE v_name text;
BEGIN
  SELECT s.name INTO v_name
  FROM public.sites s
  WHERE s.id=NEW.site_id AND s.user_id=NEW.owner_id;
  NEW.site_name_snapshot:=COALESCE(v_name,NEW.site_name_snapshot,'Website (may have been deleted)');
  NEW.site_name_snapshot_source:=CASE WHEN v_name IS NULL THEN 'deleted_fallback' ELSE 'trial_activation' END;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.capture_trial_site_name() FROM PUBLIC,anon,authenticated,service_role;
DROP TRIGGER IF EXISTS site_template_trial_redemptions_capture_site_name ON public.site_template_trial_redemptions;
CREATE TRIGGER site_template_trial_redemptions_capture_site_name
BEFORE INSERT ON public.site_template_trial_redemptions
FOR EACH ROW EXECUTE FUNCTION public.capture_trial_site_name();

CREATE OR REPLACE FUNCTION public.get_my_site_publication_entitlements(p_site_ids uuid[])
RETURNS TABLE(
  site_id uuid,
  entitled boolean,
  expires_at timestamptz,
  trial_eligible boolean,
  trial_used boolean,
  trial_started_at timestamptz,
  trial_expires_at timestamptz,
  entitlement_source text,
  total_expires_at timestamptz,
  next_starts_at timestamptz,
  next_expires_at timestamptz,
  upcoming_entitlement_count integer
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path=''
AS $function$
  SELECT requested.site_id,
    entitlement.entitled,
    entitlement.expires_at,
    entitlement.trial_eligible,
    entitlement.trial_used,
    entitlement.trial_started_at,
    entitlement.trial_expires_at,
    entitlement.entitlement_source,
    entitlement.total_expires_at,
    entitlement.next_starts_at,
    entitlement.next_expires_at,
    entitlement.upcoming_entitlement_count
  FROM (
    SELECT DISTINCT requested_id AS site_id
    FROM pg_catalog.unnest(p_site_ids) AS ids(requested_id)
    WHERE requested_id IS NOT NULL
    LIMIT 100
  ) requested
  CROSS JOIN LATERAL public.get_my_site_publication_entitlement(requested.site_id) entitlement;
$function$;
REVOKE ALL ON FUNCTION public.get_my_site_publication_entitlements(uuid[]) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.get_my_site_publication_entitlements(uuid[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.billing_centre_schema_status_v1()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path=''
AS $function$
  SELECT
    pg_catalog.to_regclass('public.billing_orders') IS NOT NULL
    AND pg_catalog.to_regclass('public.billing_payment_attempts') IS NOT NULL
    AND pg_catalog.to_regclass('public.site_template_trial_redemptions') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.get_my_site_publication_entitlements(uuid[])') IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name='billing_orders'
        AND column_name='site_name_snapshot' AND is_nullable='NO'
    ) AND EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name='billing_orders'
        AND column_name='site_name_snapshot_source'
    )
    AND EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name='billing_payment_attempts'
        AND column_name='provider_mode'
    )
    AND EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name='site_template_trial_redemptions'
        AND column_name='site_name_snapshot' AND is_nullable='NO'
    )
    AND EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name='site_template_trial_redemptions'
        AND column_name='site_name_snapshot_source'
    )
    AND pg_catalog.pg_get_function_result(
      'public.get_my_site_publication_entitlements(uuid[])'::regprocedure
    ) LIKE '%upcoming_entitlement_count integer%';
$function$;
REVOKE ALL ON FUNCTION public.billing_centre_schema_status_v1() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.billing_centre_schema_status_v1() TO service_role;

DO $verify$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='billing_orders' AND column_name='site_name_snapshot'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='billing_payment_attempts' AND column_name='provider_mode'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='site_template_trial_redemptions' AND column_name='site_name_snapshot'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='billing_orders' AND column_name='site_name_snapshot_source'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='site_template_trial_redemptions' AND column_name='site_name_snapshot_source'
  ) OR pg_catalog.to_regprocedure('public.get_my_site_publication_entitlements(uuid[])') IS NULL THEN
    RAISE EXCEPTION 'Billing Centre history contract is incomplete';
  END IF;
END;
$verify$;
