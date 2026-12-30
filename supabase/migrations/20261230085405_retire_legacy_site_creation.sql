-- Existing websites, snapshots, renewals and idempotent replays are unchanged.
-- ClassLink uses the historical education schema with its own internal slug.
SET LOCAL lock_timeout = '3s';
CREATE OR REPLACE FUNCTION private.reject_retired_site_creation()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.template_id IN ('tpl_biostudio_v1', 'tpl_gym_membership_manager_v1', 'tpl_rentanything_auto_v1')
     OR (NEW.template_id = 'tpl_skillbridge_education_v1' AND COALESCE(NEW.slug,'') NOT LIKE 'classlink-%') THEN
    RAISE EXCEPTION 'Template is not approved for customer creation' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.reject_retired_site_creation() FROM PUBLIC, anon, authenticated, service_role;
CREATE OR REPLACE TRIGGER sites_block_retired_creation BEFORE INSERT ON public.sites
FOR EACH ROW EXECUTE FUNCTION private.reject_retired_site_creation();
