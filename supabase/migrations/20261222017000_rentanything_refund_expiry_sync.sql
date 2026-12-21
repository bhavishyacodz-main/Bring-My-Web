-- Keep RentAnything operational access exactly synchronized when a site
-- entitlement is granted, renewed, shortened by refund, or removed.
CREATE OR REPLACE FUNCTION rental.sync_site_publishing_entitlement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=''
AS $$
DECLARE
  v_site_id uuid;
  v_expires_at timestamptz;
BEGIN
  v_site_id:=CASE WHEN TG_OP='DELETE' THEN OLD.site_id ELSE NEW.site_id END;

  IF EXISTS (
    SELECT 1 FROM public.sites s
    WHERE s.id=v_site_id AND s.template_id='tpl_rentanything_auto_v1'
  ) THEN
    SELECT pg_catalog.max(e.expires_at) INTO v_expires_at
    FROM public.site_publish_entitlements e
    JOIN public.sites s ON s.id=e.site_id AND s.user_id=e.owner_id
    WHERE e.site_id=v_site_id
      AND s.template_id='tpl_rentanything_auto_v1';

    INSERT INTO rental.access AS current_access(site,valid_until)
    VALUES(v_site_id,COALESCE(v_expires_at,pg_catalog.now()))
    ON CONFLICT(site) DO UPDATE
      SET valid_until=EXCLUDED.valid_until;
  END IF;

  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS site_publish_entitlements_sync_rental_access
  ON public.site_publish_entitlements;

CREATE TRIGGER site_publish_entitlements_sync_rental_access
  AFTER INSERT OR UPDATE OF expires_at OR DELETE
  ON public.site_publish_entitlements
  FOR EACH ROW EXECUTE FUNCTION rental.sync_site_publishing_entitlement();

-- Correct any stale operational expiry left by earlier entitlement changes.
UPDATE rental.access AS current_access
SET valid_until=COALESCE((
  SELECT pg_catalog.max(e.expires_at)
  FROM public.site_publish_entitlements e
  JOIN public.sites s ON s.id=e.site_id AND s.user_id=e.owner_id
  WHERE e.site_id=current_access.site
    AND s.template_id='tpl_rentanything_auto_v1'
),pg_catalog.now())
WHERE EXISTS (
  SELECT 1 FROM public.sites s
  WHERE s.id=current_access.site
    AND s.template_id='tpl_rentanything_auto_v1'
);
