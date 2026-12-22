-- Publish only the active membership plans configured by the gym owner.
-- The public projection contains no member or owner personal information.

CREATE OR REPLACE FUNCTION public.gym_get_public_membership_plans(p_site_id uuid)
RETURNS TABLE (
  id uuid,
  name text,
  duration_months integer,
  price_inr integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT plan.id, plan.name, plan.duration_months, plan.price_inr
  FROM public.gym_membership_plans AS plan
  JOIN public.sites AS site
    ON site.id = plan.site_id
   AND site.template_id = 'tpl_gym_membership_manager_v1'
  JOIN public.site_publications AS publication
    ON publication.site_id = site.id
   AND publication.publication_version = site.published_version
  JOIN public.site_publish_entitlements AS entitlement
    ON entitlement.site_id = site.id
   AND entitlement.owner_id = site.user_id
  WHERE plan.site_id = p_site_id
    AND plan.is_active
    AND entitlement.starts_at <= pg_catalog.now()
    AND entitlement.expires_at > pg_catalog.now()
    AND NOT public.is_site_deletion_pending(site.id)
  ORDER BY plan.duration_months, plan.price_inr, plan.name;
$$;

REVOKE ALL ON FUNCTION public.gym_get_public_membership_plans(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.gym_get_public_membership_plans(uuid) TO anon, authenticated;
