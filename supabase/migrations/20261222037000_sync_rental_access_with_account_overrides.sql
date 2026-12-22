-- Keep RentAnything operations access in sync with both site-specific
-- publishing entitlements and permanent account-level complimentary overrides.
-- A NULL account override expiry represents permanent access as timestamptz infinity.
CREATE OR REPLACE FUNCTION rental.refresh_site_access_entitlement(p_site_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_owner_id uuid;
  v_valid_until timestamptz;
BEGIN
  SELECT s.user_id INTO v_owner_id
  FROM public.sites s
  WHERE s.id = p_site_id
    AND s.template_id = 'tpl_rentanything_auto_v1';

  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT pg_catalog.max(grant_row.valid_until)
  INTO v_valid_until
  FROM (
    SELECT COALESCE(o.expires_at, 'infinity'::timestamptz) AS valid_until
    FROM public.site_publish_account_overrides o
    WHERE o.owner_id = v_owner_id
    UNION ALL
    SELECT e.expires_at AS valid_until
    FROM public.site_publish_entitlements e
    WHERE e.site_id = p_site_id
      AND e.owner_id = v_owner_id
  ) AS grant_row;

  INSERT INTO rental.access AS current_access(site, valid_until)
  VALUES (p_site_id, COALESCE(v_valid_until, '-infinity'::timestamptz))
  ON CONFLICT (site) DO UPDATE
    SET valid_until = EXCLUDED.valid_until;
END;
$$;

REVOKE ALL ON FUNCTION rental.refresh_site_access_entitlement(uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION rental.sync_site_publishing_entitlement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM rental.refresh_site_access_entitlement(OLD.site_id);
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.site_id IS DISTINCT FROM NEW.site_id THEN
    PERFORM rental.refresh_site_access_entitlement(OLD.site_id);
  END IF;

  PERFORM rental.refresh_site_access_entitlement(NEW.site_id);
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION rental.sync_site_publishing_entitlement()
  FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS site_publish_entitlements_sync_rental_access
  ON public.site_publish_entitlements;

CREATE TRIGGER site_publish_entitlements_sync_rental_access
  AFTER INSERT OR DELETE OR UPDATE OF site_id, owner_id, starts_at, expires_at
  ON public.site_publish_entitlements
  FOR EACH ROW EXECUTE FUNCTION rental.sync_site_publishing_entitlement();

CREATE OR REPLACE FUNCTION rental.sync_account_publication_override()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_owner_id uuid;
  v_site_id uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_owner_id := OLD.owner_id;
  ELSE
    v_owner_id := NEW.owner_id;
  END IF;

  FOR v_site_id IN
    SELECT s.id
    FROM public.sites s
    WHERE s.user_id = v_owner_id
      AND s.template_id = 'tpl_rentanything_auto_v1'
  LOOP
    PERFORM rental.refresh_site_access_entitlement(v_site_id);
  END LOOP;

  IF TG_OP = 'UPDATE' AND OLD.owner_id IS DISTINCT FROM NEW.owner_id THEN
    FOR v_site_id IN
      SELECT s.id
      FROM public.sites s
      WHERE s.user_id = OLD.owner_id
        AND s.template_id = 'tpl_rentanything_auto_v1'
    LOOP
      PERFORM rental.refresh_site_access_entitlement(v_site_id);
    END LOOP;
  END IF;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION rental.sync_account_publication_override()
  FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS site_publish_account_overrides_sync_rental_access
  ON public.site_publish_account_overrides;

CREATE TRIGGER site_publish_account_overrides_sync_rental_access
  AFTER INSERT OR DELETE OR UPDATE OF owner_id, starts_at, expires_at
  ON public.site_publish_account_overrides
  FOR EACH ROW EXECUTE FUNCTION rental.sync_account_publication_override();

CREATE OR REPLACE FUNCTION rental.sync_new_rental_site_access()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.template_id = 'tpl_rentanything_auto_v1' THEN
    PERFORM rental.refresh_site_access_entitlement(NEW.id);
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION rental.sync_new_rental_site_access()
  FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS sites_sync_rental_access_entitlement ON public.sites;

CREATE TRIGGER sites_sync_rental_access_entitlement
  AFTER INSERT OR UPDATE OF user_id, template_id
  ON public.sites
  FOR EACH ROW EXECUTE FUNCTION rental.sync_new_rental_site_access();

-- Reconcile existing rental sites, including account-level complimentary access.
DO $$
DECLARE
  v_site_id uuid;
BEGIN
  FOR v_site_id IN
    SELECT s.id
    FROM public.sites s
    WHERE s.template_id = 'tpl_rentanything_auto_v1'
  LOOP
    PERFORM rental.refresh_site_access_entitlement(v_site_id);
  END LOOP;
END;
$$;
