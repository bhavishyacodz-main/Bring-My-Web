-- Bring RentAnything into the Version 1.0 catalogue and keep its rental
-- operations entitlement aligned with the site's publishing entitlement.
-- The owner still controls whether new rental requests are accepted.

DO $$
DECLARE v_count integer;
BEGIN
  SELECT pg_catalog.count(*) INTO v_count
  FROM public.site_template_registry
  WHERE template_id='tpl_rentanything_auto_v1'
    AND template_version='1.0.0'
    AND content_schema_version=1;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'RentAnything 1.0 schema registration is missing or ambiguous';
  END IF;

  UPDATE public.site_template_registry
  SET publication_status='published'
  WHERE template_id='tpl_rentanything_auto_v1'
    AND template_version='1.0.0'
    AND content_schema_version=1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RentAnything 1.0 could not be published';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION rental.sync_site_publishing_entitlement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=''
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.sites s
    WHERE s.id=NEW.site_id AND s.template_id='tpl_rentanything_auto_v1'
  ) THEN
    INSERT INTO rental.access AS current_access(site,valid_until)
    VALUES(NEW.site_id,NEW.expires_at)
    ON CONFLICT(site) DO UPDATE
      SET valid_until=GREATEST(current_access.valid_until,EXCLUDED.valid_until);
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION rental.sync_site_publishing_entitlement()
  FROM PUBLIC,anon,authenticated,service_role;

CREATE TRIGGER site_publish_entitlements_sync_rental_access
  AFTER INSERT ON public.site_publish_entitlements
  FOR EACH ROW EXECUTE FUNCTION rental.sync_site_publishing_entitlement();

-- Reconcile existing rental entitlements without changing owner intake settings.
INSERT INTO rental.access AS current_access(site,valid_until)
SELECT s.id,pg_catalog.max(e.expires_at)
FROM public.sites s
JOIN public.site_publish_entitlements e ON e.site_id=s.id AND e.owner_id=s.user_id
WHERE s.template_id='tpl_rentanything_auto_v1'
GROUP BY s.id
ON CONFLICT(site) DO UPDATE
  SET valid_until=GREATEST(current_access.valid_until,EXCLUDED.valid_until);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.site_template_registry
    WHERE template_id='tpl_rentanything_auto_v1'
      AND publication_status='published'
  ) THEN
    RAISE EXCEPTION 'RentAnything publication activation failed';
  END IF;
END;
$$;
