-- Defense in depth for Gym tenant identity and financial-history retention.
-- Composite foreign keys already bind child rows to (id, site_id, owner_id); these
-- changes prevent authenticated owners from moving or deleting their source records.

CREATE OR REPLACE FUNCTION public.gym_reject_identity_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.site_id IS DISTINCT FROM OLD.site_id
     OR NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN
    RAISE EXCEPTION 'Gym record identity and ownership cannot be changed'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS gym_members_identity_immutable ON public.gym_members;
CREATE TRIGGER gym_members_identity_immutable
BEFORE UPDATE OF id, site_id, owner_id ON public.gym_members
FOR EACH ROW EXECUTE FUNCTION public.gym_reject_identity_change();

DROP TRIGGER IF EXISTS gym_plans_identity_immutable ON public.gym_membership_plans;
CREATE TRIGGER gym_plans_identity_immutable
BEFORE UPDATE OF id, site_id, owner_id ON public.gym_membership_plans
FOR EACH ROW EXECUTE FUNCTION public.gym_reject_identity_change();

CREATE OR REPLACE FUNCTION public.gym_reject_profile_identity_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF NEW.site_id IS DISTINCT FROM OLD.site_id OR NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN
    RAISE EXCEPTION 'Gym profile ownership cannot be changed'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS gym_profiles_identity_immutable ON public.gym_profiles;
CREATE TRIGGER gym_profiles_identity_immutable
BEFORE UPDATE OF site_id, owner_id ON public.gym_profiles
FOR EACH ROW EXECUTE FUNCTION public.gym_reject_profile_identity_change();

REVOKE ALL ON FUNCTION public.gym_reject_identity_change() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.gym_reject_profile_identity_change() FROM PUBLIC, anon, authenticated;

-- PostgreSQL column-level grants survive a table-level REVOKE. Remove the
-- remaining direct owner/site identity updates explicitly.
REVOKE UPDATE (site_id, owner_id) ON public.gym_profiles FROM authenticated;

-- Profile identity and creation time are server-owned. The auth profile
-- upsert may submit the existing id, but it cannot move the row to another id.
CREATE OR REPLACE FUNCTION public.profiles_enforce_identity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.created_at := pg_catalog.clock_timestamp();
    RETURN NEW;
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Profile identity and creation time are immutable'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS profiles_created_at_server_owned ON public.profiles;
CREATE TRIGGER profiles_created_at_server_owned
BEFORE INSERT ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.profiles_enforce_identity();

DROP TRIGGER IF EXISTS profiles_identity_immutable ON public.profiles;
CREATE TRIGGER profiles_identity_immutable
BEFORE UPDATE OF id, created_at ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.profiles_enforce_identity();

REVOKE ALL ON FUNCTION public.profiles_enforce_identity() FROM PUBLIC, anon, authenticated;
-- A table-level UPDATE grant overrides a column-level REVOKE. Replace it with
-- explicit grants for every mutable profile column, excluding server-owned created_at.
REVOKE UPDATE ON public.profiles FROM authenticated;
DO $profile_update_grants$
DECLARE
  v_columns text;
BEGIN
  SELECT pg_catalog.string_agg(pg_catalog.format('%I', column_name), ', ' ORDER BY ordinal_position)
    INTO v_columns
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'profiles'
    AND column_name <> 'created_at';
  IF v_columns IS NOT NULL THEN
    EXECUTE 'GRANT UPDATE (' || v_columns || ') ON public.profiles TO authenticated';
  END IF;
END;
$profile_update_grants$;

-- Private helper tables/functions are reached only through reviewed SECURITY DEFINER RPCs.
-- Client roles do not need direct schema visibility or name-resolution privileges.
REVOKE USAGE ON SCHEMA private FROM anon, authenticated;

-- Members and plans are deactivated/retained rather than hard-deleted. Foreign keys
-- continue to protect historical payments and memberships.
REVOKE DELETE ON public.gym_members, public.gym_membership_plans FROM authenticated;
DROP POLICY IF EXISTS gym_members_owner_delete ON public.gym_members;
DROP POLICY IF EXISTS gym_plans_owner_delete ON public.gym_membership_plans;

-- Profile setup and counter maintenance are performed by the SECURITY DEFINER workspace RPC.
REVOKE INSERT, UPDATE, DELETE ON public.gym_profiles FROM authenticated;
DROP POLICY IF EXISTS gym_profiles_owner_insert ON public.gym_profiles;
DROP POLICY IF EXISTS gym_profiles_owner_update ON public.gym_profiles;
DROP POLICY IF EXISTS gym_profiles_owner_delete ON public.gym_profiles;

-- Strengthen read policies with the owning site and the matching tenant graph.
DROP POLICY IF EXISTS gym_payments_owner_read ON public.gym_payments;
CREATE POLICY gym_payments_owner_read ON public.gym_payments
FOR SELECT TO authenticated
USING (
  owner_id = (SELECT auth.uid())
  AND EXISTS (
    SELECT 1 FROM public.sites site
    WHERE site.id = gym_payments.site_id
      AND site.user_id = gym_payments.owner_id
      AND site.template_id = 'tpl_gym_membership_manager_v1'
  )
  AND EXISTS (
    SELECT 1 FROM public.gym_members member
    WHERE member.id = gym_payments.member_id
      AND member.site_id = gym_payments.site_id
      AND member.owner_id = gym_payments.owner_id
  )
  AND EXISTS (
    SELECT 1 FROM public.gym_membership_plans plan
    WHERE plan.id = gym_payments.plan_id
      AND plan.site_id = gym_payments.site_id
      AND plan.owner_id = gym_payments.owner_id
  )
);

DROP POLICY IF EXISTS gym_memberships_owner_read ON public.gym_memberships;
CREATE POLICY gym_memberships_owner_read ON public.gym_memberships
FOR SELECT TO authenticated
USING (
  owner_id = (SELECT auth.uid())
  AND EXISTS (
    SELECT 1 FROM public.sites site
    WHERE site.id = gym_memberships.site_id
      AND site.user_id = gym_memberships.owner_id
      AND site.template_id = 'tpl_gym_membership_manager_v1'
  )
  AND EXISTS (
    SELECT 1 FROM public.gym_members member
    WHERE member.id = gym_memberships.member_id
      AND member.site_id = gym_memberships.site_id
      AND member.owner_id = gym_memberships.owner_id
  )
  AND EXISTS (
    SELECT 1 FROM public.gym_payments payment
    WHERE payment.id = gym_memberships.payment_id
      AND payment.site_id = gym_memberships.site_id
      AND payment.owner_id = gym_memberships.owner_id
  )
);

DROP POLICY IF EXISTS gym_reminders_owner_read ON public.gym_reminder_logs;
CREATE POLICY gym_reminders_owner_read ON public.gym_reminder_logs
FOR SELECT TO authenticated
USING (
  owner_id = (SELECT auth.uid())
  AND EXISTS (
    SELECT 1 FROM public.sites site
    WHERE site.id = gym_reminder_logs.site_id
      AND site.user_id = gym_reminder_logs.owner_id
      AND site.template_id = 'tpl_gym_membership_manager_v1'
  )
  AND EXISTS (
    SELECT 1 FROM public.gym_members member
    WHERE member.id = gym_reminder_logs.member_id
      AND member.site_id = gym_reminder_logs.site_id
      AND member.owner_id = gym_reminder_logs.owner_id
  )
  AND EXISTS (
    SELECT 1 FROM public.gym_memberships membership
    WHERE membership.id = gym_reminder_logs.membership_id
      AND membership.site_id = gym_reminder_logs.site_id
      AND membership.owner_id = gym_reminder_logs.owner_id
      AND membership.member_id = gym_reminder_logs.member_id
  )
);
