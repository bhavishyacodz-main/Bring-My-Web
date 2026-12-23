-- Expired Gym Manager customers retain read-only access to their records.
DROP POLICY IF EXISTS gym_profiles_owner_all ON public.gym_profiles;
DROP POLICY IF EXISTS gym_plans_owner_all ON public.gym_membership_plans;
DROP POLICY IF EXISTS gym_members_owner_all ON public.gym_members;

CREATE POLICY gym_profiles_owner_select ON public.gym_profiles FOR SELECT TO authenticated
USING (owner_id=(SELECT auth.uid()) AND EXISTS (
  SELECT 1 FROM public.sites s WHERE s.id=gym_profiles.site_id AND s.user_id=(SELECT auth.uid())
    AND s.template_id='tpl_gym_membership_manager_v1'
));
CREATE POLICY gym_profiles_owner_insert ON public.gym_profiles FOR INSERT TO authenticated
WITH CHECK (owner_id=(SELECT auth.uid()) AND EXISTS (
  SELECT 1 FROM public.sites s JOIN public.site_publish_entitlements e ON e.site_id=s.id AND e.owner_id=s.user_id
  WHERE s.id=gym_profiles.site_id AND s.user_id=(SELECT auth.uid()) AND s.template_id='tpl_gym_membership_manager_v1'
    AND e.starts_at<=pg_catalog.now() AND e.expires_at>pg_catalog.now()
));
CREATE POLICY gym_profiles_owner_update ON public.gym_profiles FOR UPDATE TO authenticated
USING (owner_id=(SELECT auth.uid()) AND EXISTS (
  SELECT 1 FROM public.sites s JOIN public.site_publish_entitlements e ON e.site_id=s.id AND e.owner_id=s.user_id
  WHERE s.id=gym_profiles.site_id AND s.user_id=(SELECT auth.uid()) AND s.template_id='tpl_gym_membership_manager_v1'
    AND e.starts_at<=pg_catalog.now() AND e.expires_at>pg_catalog.now()
))
WITH CHECK (owner_id=(SELECT auth.uid()) AND EXISTS (
  SELECT 1 FROM public.sites s JOIN public.site_publish_entitlements e ON e.site_id=s.id AND e.owner_id=s.user_id
  WHERE s.id=gym_profiles.site_id AND s.user_id=(SELECT auth.uid()) AND s.template_id='tpl_gym_membership_manager_v1'
    AND e.starts_at<=pg_catalog.now() AND e.expires_at>pg_catalog.now()
));
CREATE POLICY gym_profiles_owner_delete ON public.gym_profiles FOR DELETE TO authenticated
USING (owner_id=(SELECT auth.uid()) AND EXISTS (
  SELECT 1 FROM public.sites s JOIN public.site_publish_entitlements e ON e.site_id=s.id AND e.owner_id=s.user_id
  WHERE s.id=gym_profiles.site_id AND s.user_id=(SELECT auth.uid()) AND s.template_id='tpl_gym_membership_manager_v1'
    AND e.starts_at<=pg_catalog.now() AND e.expires_at>pg_catalog.now()
));

CREATE POLICY gym_plans_owner_select ON public.gym_membership_plans FOR SELECT TO authenticated
USING (owner_id=(SELECT auth.uid()) AND EXISTS (
  SELECT 1 FROM public.sites s WHERE s.id=gym_membership_plans.site_id AND s.user_id=(SELECT auth.uid())
    AND s.template_id='tpl_gym_membership_manager_v1'
));
CREATE POLICY gym_plans_owner_insert ON public.gym_membership_plans FOR INSERT TO authenticated
WITH CHECK (owner_id=(SELECT auth.uid()) AND EXISTS (
  SELECT 1 FROM public.sites s JOIN public.site_publish_entitlements e ON e.site_id=s.id AND e.owner_id=s.user_id
  WHERE s.id=gym_membership_plans.site_id AND s.user_id=(SELECT auth.uid()) AND s.template_id='tpl_gym_membership_manager_v1'
    AND e.starts_at<=pg_catalog.now() AND e.expires_at>pg_catalog.now()
));
CREATE POLICY gym_plans_owner_update ON public.gym_membership_plans FOR UPDATE TO authenticated
USING (owner_id=(SELECT auth.uid()) AND EXISTS (
  SELECT 1 FROM public.sites s JOIN public.site_publish_entitlements e ON e.site_id=s.id AND e.owner_id=s.user_id
  WHERE s.id=gym_membership_plans.site_id AND s.user_id=(SELECT auth.uid()) AND s.template_id='tpl_gym_membership_manager_v1'
    AND e.starts_at<=pg_catalog.now() AND e.expires_at>pg_catalog.now()
))
WITH CHECK (owner_id=(SELECT auth.uid()) AND EXISTS (
  SELECT 1 FROM public.sites s JOIN public.site_publish_entitlements e ON e.site_id=s.id AND e.owner_id=s.user_id
  WHERE s.id=gym_membership_plans.site_id AND s.user_id=(SELECT auth.uid()) AND s.template_id='tpl_gym_membership_manager_v1'
    AND e.starts_at<=pg_catalog.now() AND e.expires_at>pg_catalog.now()
));
CREATE POLICY gym_plans_owner_delete ON public.gym_membership_plans FOR DELETE TO authenticated
USING (owner_id=(SELECT auth.uid()) AND EXISTS (
  SELECT 1 FROM public.sites s JOIN public.site_publish_entitlements e ON e.site_id=s.id AND e.owner_id=s.user_id
  WHERE s.id=gym_membership_plans.site_id AND s.user_id=(SELECT auth.uid()) AND s.template_id='tpl_gym_membership_manager_v1'
    AND e.starts_at<=pg_catalog.now() AND e.expires_at>pg_catalog.now()
));

CREATE POLICY gym_members_owner_select ON public.gym_members FOR SELECT TO authenticated
USING (owner_id=(SELECT auth.uid()) AND EXISTS (
  SELECT 1 FROM public.sites s WHERE s.id=gym_members.site_id AND s.user_id=(SELECT auth.uid())
    AND s.template_id='tpl_gym_membership_manager_v1'
));
CREATE POLICY gym_members_owner_insert ON public.gym_members FOR INSERT TO authenticated
WITH CHECK (owner_id=(SELECT auth.uid()) AND EXISTS (
  SELECT 1 FROM public.sites s JOIN public.site_publish_entitlements e ON e.site_id=s.id AND e.owner_id=s.user_id
  WHERE s.id=gym_members.site_id AND s.user_id=(SELECT auth.uid()) AND s.template_id='tpl_gym_membership_manager_v1'
    AND e.starts_at<=pg_catalog.now() AND e.expires_at>pg_catalog.now()
));
CREATE POLICY gym_members_owner_update ON public.gym_members FOR UPDATE TO authenticated
USING (owner_id=(SELECT auth.uid()) AND EXISTS (
  SELECT 1 FROM public.sites s JOIN public.site_publish_entitlements e ON e.site_id=s.id AND e.owner_id=s.user_id
  WHERE s.id=gym_members.site_id AND s.user_id=(SELECT auth.uid()) AND s.template_id='tpl_gym_membership_manager_v1'
    AND e.starts_at<=pg_catalog.now() AND e.expires_at>pg_catalog.now()
))
WITH CHECK (owner_id=(SELECT auth.uid()) AND EXISTS (
  SELECT 1 FROM public.sites s JOIN public.site_publish_entitlements e ON e.site_id=s.id AND e.owner_id=s.user_id
  WHERE s.id=gym_members.site_id AND s.user_id=(SELECT auth.uid()) AND s.template_id='tpl_gym_membership_manager_v1'
    AND e.starts_at<=pg_catalog.now() AND e.expires_at>pg_catalog.now()
));
CREATE POLICY gym_members_owner_delete ON public.gym_members FOR DELETE TO authenticated
USING (owner_id=(SELECT auth.uid()) AND EXISTS (
  SELECT 1 FROM public.sites s JOIN public.site_publish_entitlements e ON e.site_id=s.id AND e.owner_id=s.user_id
  WHERE s.id=gym_members.site_id AND s.user_id=(SELECT auth.uid()) AND s.template_id='tpl_gym_membership_manager_v1'
    AND e.starts_at<=pg_catalog.now() AND e.expires_at>pg_catalog.now()
));
