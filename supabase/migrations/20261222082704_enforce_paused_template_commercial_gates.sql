-- Keep paused templates out of checkout and block publishing existing drafts.
-- Existing drafts, sites, plan history, entitlements and billing records are preserved.

-- The public plan catalogue is RLS-filtered by is_active. Deactivate all
-- RentAnything plans without deleting their approved prices or resource limits.
-- The earlier activation migration published this registry row. Explicitly pause
-- the authoritative database registry as well as the application manifest so
-- existing drafts cannot be published or rolled back during the launch pause.
UPDATE public.site_template_registry
SET publication_status = 'unpublished'
WHERE template_id = 'tpl_rentanything_auto_v1'
  AND publication_status = 'published';

UPDATE public.commercial_plan_catalog
SET is_active = false, updated_at = pg_catalog.now()
WHERE template_id = 'tpl_rentanything_auto_v1'
  AND is_active = true;

-- Prevent owner/service-role plan maintenance from reactivating plans while
-- the corresponding template remains unpublished in the authoritative registry.
CREATE OR REPLACE FUNCTION public.enforce_commercial_plan_template_publication()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.is_active IS TRUE AND NOT EXISTS (
    SELECT 1
    FROM public.site_template_registry registry
    WHERE registry.template_id = NEW.template_id
      AND registry.publication_status = 'published'
  ) THEN
    RAISE EXCEPTION 'TEMPLATE_NOT_AVAILABLE'
      USING ERRCODE = '42501',
            HINT = 'Commercial plans cannot be activated for an unpublished template.';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_commercial_plan_template_publication()
  FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS commercial_plan_catalog_require_published_template
  ON public.commercial_plan_catalog;
CREATE TRIGGER commercial_plan_catalog_require_published_template
  BEFORE INSERT OR UPDATE OF template_id, is_active
  ON public.commercial_plan_catalog
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_commercial_plan_template_publication();

-- Existing drafts may remain editable, but publication and rollback must not
-- create a public version for a template that has been paused.
CREATE OR REPLACE FUNCTION public.enforce_site_publication_entitlement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_owner_id uuid;
  v_template_id text;
BEGIN
  SELECT s.user_id, s.template_id
    INTO v_owner_id, v_template_id
  FROM public.sites s
  WHERE s.id = NEW.site_id
  FOR UPDATE;

  IF NOT FOUND OR v_owner_id IS DISTINCT FROM NEW.created_by THEN
    RAISE EXCEPTION 'Website is unavailable' USING ERRCODE = 'P0002';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.site_template_registry registry
    WHERE registry.template_id = v_template_id
      AND registry.publication_status = 'published'
  ) THEN
    RAISE EXCEPTION 'TEMPLATE_NOT_AVAILABLE'
      USING ERRCODE = '42501',
            HINT = 'This template is paused and cannot be published.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.site_publish_entitlements e
    WHERE e.site_id = NEW.site_id
      AND e.starts_at <= pg_catalog.now()
      AND e.expires_at > pg_catalog.now()
  ) THEN
    RAISE EXCEPTION 'PUBLISH_ENTITLEMENT_REQUIRED'
      USING ERRCODE = 'P0001',
            HINT = 'Renew publishing access to make this website public again.';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_site_publication_entitlement()
  FROM PUBLIC, anon, authenticated, service_role;
