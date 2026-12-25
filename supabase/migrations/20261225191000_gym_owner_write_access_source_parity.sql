-- Keep the Gym owner-write helper in the migration history, not only in the
-- hosted schema. Paid site entitlements and active account-level complimentary
-- overrides are the two supported access paths.
CREATE OR REPLACE FUNCTION public.gym_owner_write_allowed(p_site_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT COALESCE(EXISTS (
    SELECT 1
    FROM public.sites site
    WHERE site.id = p_site_id
      AND site.user_id = auth.uid()
      AND site.template_id = 'tpl_gym_membership_manager_v1'
      AND NOT public.is_site_deletion_pending(site.id)
      AND (
        EXISTS (
          SELECT 1
          FROM public.site_publish_entitlements entitlement
          WHERE entitlement.site_id = site.id
            AND entitlement.owner_id = site.user_id
            AND entitlement.starts_at <= pg_catalog.now()
            AND entitlement.expires_at > pg_catalog.now()
        )
        OR EXISTS (
          SELECT 1
          FROM public.site_publish_account_overrides account_override
          WHERE account_override.owner_id = site.user_id
            AND account_override.starts_at <= pg_catalog.now()
            AND (account_override.expires_at IS NULL OR account_override.expires_at > pg_catalog.now())
        )
      )
  ), false);
$function$;

REVOKE ALL ON FUNCTION public.gym_owner_write_allowed(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gym_owner_write_allowed(uuid) TO authenticated;
