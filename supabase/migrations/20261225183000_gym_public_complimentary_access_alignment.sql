-- Make every public Gym projection follow the same paid-or-complimentary publication policy.
CREATE OR REPLACE FUNCTION public.gym_get_public_profile(p_site_id uuid)
RETURNS TABLE(gym_name text, location text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT profile.gym_name, profile.location
  FROM public.gym_profiles profile
  JOIN public.sites site
    ON site.id = profile.site_id AND site.user_id = profile.owner_id
  JOIN public.site_publications publication
    ON publication.site_id = site.id
   AND publication.publication_version = site.published_version
  WHERE profile.site_id = p_site_id
    AND site.template_id = 'tpl_gym_membership_manager_v1'
    AND (
      EXISTS (
        SELECT 1 FROM public.site_publish_entitlements entitlement
        WHERE entitlement.site_id = site.id AND entitlement.owner_id = site.user_id
          AND entitlement.starts_at <= pg_catalog.now() AND entitlement.expires_at > pg_catalog.now()
      )
      OR EXISTS (
        SELECT 1 FROM public.site_publish_account_overrides account_override
        WHERE account_override.owner_id = site.user_id
          AND account_override.starts_at <= pg_catalog.now()
          AND (account_override.expires_at IS NULL OR account_override.expires_at > pg_catalog.now())
      )
    )
    AND NOT public.is_site_deletion_pending(site.id)
  LIMIT 1;
$function$;

CREATE OR REPLACE FUNCTION public.gym_get_public_membership_plans(p_site_id uuid)
RETURNS TABLE(id uuid, name text, duration_months integer, price_inr integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT plan.id, plan.name, plan.duration_months, plan.price_inr
  FROM public.gym_membership_plans plan
  JOIN public.sites site
    ON site.id = plan.site_id
   AND site.user_id = plan.owner_id
   AND site.template_id = 'tpl_gym_membership_manager_v1'
  JOIN public.site_publications publication
    ON publication.site_id = site.id
   AND publication.publication_version = site.published_version
  WHERE plan.site_id = p_site_id
    AND plan.is_active
    AND public.is_site_publication_entitled(site.id)
    AND NOT public.is_site_deletion_pending(site.id)
  ORDER BY plan.duration_months, plan.price_inr, plan.name, plan.id;
$function$;

REVOKE ALL ON FUNCTION public.gym_get_public_profile(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.gym_get_public_profile(uuid) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.gym_get_public_membership_plans(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.gym_get_public_membership_plans(uuid) TO anon, authenticated;
