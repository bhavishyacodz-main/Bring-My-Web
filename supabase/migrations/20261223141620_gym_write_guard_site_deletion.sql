-- A Gym workspace becomes read-only while its website deletion request is pending.
-- This is enforced in the database as well as the UI/API.
CREATE OR REPLACE FUNCTION public.gym_owner_write_allowed(p_site_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.sites s
    WHERE s.id = p_site_id
      AND s.user_id = auth.uid()
      AND s.template_id = 'tpl_gym_membership_manager_v1'
      AND NOT public.is_site_deletion_pending(s.id)
      AND (
        EXISTS (
          SELECT 1
          FROM public.site_publish_entitlements e
          WHERE e.site_id = s.id
            AND e.owner_id = s.user_id
            AND e.starts_at <= pg_catalog.now()
            AND e.expires_at > pg_catalog.now()
        )
        OR EXISTS (
          SELECT 1
          FROM public.site_publish_account_overrides o
          WHERE o.owner_id = s.user_id
            AND o.starts_at <= pg_catalog.now()
            AND (o.expires_at IS NULL OR o.expires_at > pg_catalog.now())
        )
      )
  );
$function$;

REVOKE ALL ON FUNCTION public.gym_owner_write_allowed(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gym_owner_write_allowed(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.gym_assert_owner_access(p_site_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_owner uuid := auth.uid();
BEGIN
  IF v_owner IS NULL OR p_site_id IS NULL
     OR NOT public.gym_owner_write_allowed(p_site_id) THEN
    RAISE EXCEPTION 'Active Gym Manager access is required and the website must not be pending deletion'
      USING ERRCODE = '42501';
  END IF;
  RETURN v_owner;
END;
$function$;

REVOKE ALL ON FUNCTION public.gym_assert_owner_access(uuid) FROM PUBLIC, anon, authenticated, service_role;

DROP POLICY IF EXISTS gym_profiles_owner_insert ON public.gym_profiles;
CREATE POLICY gym_profiles_owner_insert ON public.gym_profiles FOR INSERT TO authenticated
WITH CHECK (owner_id = (SELECT auth.uid()) AND public.gym_owner_write_allowed(site_id));

DROP POLICY IF EXISTS gym_profiles_owner_update ON public.gym_profiles;
CREATE POLICY gym_profiles_owner_update ON public.gym_profiles FOR UPDATE TO authenticated
USING (owner_id = (SELECT auth.uid()) AND public.gym_owner_write_allowed(site_id))
WITH CHECK (owner_id = (SELECT auth.uid()) AND public.gym_owner_write_allowed(site_id));

DROP POLICY IF EXISTS gym_profiles_owner_delete ON public.gym_profiles;
CREATE POLICY gym_profiles_owner_delete ON public.gym_profiles FOR DELETE TO authenticated
USING (owner_id = (SELECT auth.uid()) AND public.gym_owner_write_allowed(site_id));

DROP POLICY IF EXISTS gym_plans_owner_insert ON public.gym_membership_plans;
CREATE POLICY gym_plans_owner_insert ON public.gym_membership_plans FOR INSERT TO authenticated
WITH CHECK (owner_id = (SELECT auth.uid()) AND public.gym_owner_write_allowed(site_id));

DROP POLICY IF EXISTS gym_plans_owner_update ON public.gym_membership_plans;
CREATE POLICY gym_plans_owner_update ON public.gym_membership_plans FOR UPDATE TO authenticated
USING (owner_id = (SELECT auth.uid()) AND public.gym_owner_write_allowed(site_id))
WITH CHECK (owner_id = (SELECT auth.uid()) AND public.gym_owner_write_allowed(site_id));

DROP POLICY IF EXISTS gym_plans_owner_delete ON public.gym_membership_plans;
CREATE POLICY gym_plans_owner_delete ON public.gym_membership_plans FOR DELETE TO authenticated
USING (owner_id = (SELECT auth.uid()) AND public.gym_owner_write_allowed(site_id));

DROP POLICY IF EXISTS gym_members_owner_insert ON public.gym_members;
CREATE POLICY gym_members_owner_insert ON public.gym_members FOR INSERT TO authenticated
WITH CHECK (owner_id = (SELECT auth.uid()) AND public.gym_owner_write_allowed(site_id));

DROP POLICY IF EXISTS gym_members_owner_update ON public.gym_members;
CREATE POLICY gym_members_owner_update ON public.gym_members FOR UPDATE TO authenticated
USING (owner_id = (SELECT auth.uid()) AND public.gym_owner_write_allowed(site_id))
WITH CHECK (owner_id = (SELECT auth.uid()) AND public.gym_owner_write_allowed(site_id));

DROP POLICY IF EXISTS gym_members_owner_delete ON public.gym_members;
CREATE POLICY gym_members_owner_delete ON public.gym_members FOR DELETE TO authenticated
USING (owner_id = (SELECT auth.uid()) AND public.gym_owner_write_allowed(site_id));
