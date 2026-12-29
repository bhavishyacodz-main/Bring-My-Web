CREATE OR REPLACE FUNCTION public.enforce_one_site_per_template()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF NEW.user_id IS NULL OR NEW.template_id IS NULL THEN
    RAISE EXCEPTION 'Website owner and template are required' USING ERRCODE = '22023';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.user_id IS DISTINCT FROM OLD.user_id
       OR NEW.template_id IS DISTINCT FROM OLD.template_id
       OR (OLD.template_id = 'tpl_skillbridge_education_v1'
           AND (NEW.slug LIKE 'classlink-%') IS DISTINCT FROM (OLD.slug LIKE 'classlink-%')) THEN
      RAISE EXCEPTION 'SITE_TEMPLATE_IDENTITY_IMMUTABLE'
        USING ERRCODE = '42501',
              HINT = 'Website owner and canonical template identity cannot be changed after creation.';
    END IF;
    RETURN NEW;
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(NEW.user_id::text || ':' || NEW.template_id, 0)
  );
  IF EXISTS (
    SELECT 1 FROM public.sites s
    WHERE s.user_id = NEW.user_id
      AND s.template_id = NEW.template_id
      AND s.id IS DISTINCT FROM NEW.id
      -- Only a new ClassLink creation can ignore retired SkillBridge rows.
      -- Billing, trial history and the account draft cap remain unchanged.
      AND NOT (
        NEW.template_id = 'tpl_skillbridge_education_v1'
        AND NEW.slug LIKE 'classlink-%'
        AND s.slug NOT LIKE 'classlink-%'
      )
  ) THEN
    RAISE EXCEPTION 'SITE_TEMPLATE_ALREADY_EXISTS'
      USING ERRCODE = 'P0001',
            HINT = 'Open the existing website for this template instead of creating another.';
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.enforce_one_site_per_template() FROM PUBLIC, anon, authenticated, service_role;
CREATE OR REPLACE TRIGGER sites_one_per_template
  BEFORE INSERT OR UPDATE OF user_id, template_id, slug ON public.sites
  FOR EACH ROW EXECUTE FUNCTION public.enforce_one_site_per_template();
