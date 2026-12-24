-- Preserve purchased plan labels and duration on each membership record.
-- A later plan rename or configuration change must not rewrite member history.
ALTER TABLE public.gym_memberships
  ADD COLUMN IF NOT EXISTS plan_name_snapshot text,
  ADD COLUMN IF NOT EXISTS duration_months_snapshot integer;

UPDATE public.gym_memberships membership
SET plan_name_snapshot = COALESCE(
      (SELECT payment.plan_name_snapshot
       FROM public.gym_payments payment
       WHERE payment.id = membership.payment_id
         AND payment.site_id = membership.site_id
         AND payment.owner_id = membership.owner_id),
      (SELECT plan.name
       FROM public.gym_membership_plans plan
       WHERE plan.id = membership.plan_id
         AND plan.site_id = membership.site_id
         AND plan.owner_id = membership.owner_id)
    ),
    duration_months_snapshot = COALESCE(
      (SELECT payment.duration_months_snapshot
       FROM public.gym_payments payment
       WHERE payment.id = membership.payment_id
         AND payment.site_id = membership.site_id
         AND payment.owner_id = membership.owner_id),
      (SELECT plan.duration_months
       FROM public.gym_membership_plans plan
       WHERE plan.id = membership.plan_id
         AND plan.site_id = membership.site_id
         AND plan.owner_id = membership.owner_id)
    )
WHERE membership.plan_name_snapshot IS NULL OR membership.duration_months_snapshot IS NULL;

ALTER TABLE public.gym_memberships
  ALTER COLUMN plan_name_snapshot SET NOT NULL,
  ALTER COLUMN duration_months_snapshot SET NOT NULL;

ALTER TABLE public.gym_memberships
  DROP CONSTRAINT IF EXISTS gym_memberships_duration_months_snapshot_check;
ALTER TABLE public.gym_memberships
  ADD CONSTRAINT gym_memberships_duration_months_snapshot_check
  CHECK (duration_months_snapshot BETWEEN 1 AND 36);

CREATE OR REPLACE FUNCTION public.gym_set_membership_terms_snapshot()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_plan_name text;
  v_duration_months integer;
BEGIN
  SELECT payment.plan_name_snapshot, payment.duration_months_snapshot
  INTO v_plan_name, v_duration_months
  FROM public.gym_payments payment
  WHERE payment.id = NEW.payment_id
    AND payment.site_id = NEW.site_id
    AND payment.owner_id = NEW.owner_id
    AND payment.member_id = NEW.member_id
    AND payment.plan_id = NEW.plan_id;

  IF NOT FOUND OR v_plan_name IS NULL OR v_duration_months NOT BETWEEN 1 AND 36 THEN
    RAISE EXCEPTION 'The purchased membership terms could not be verified'
      USING ERRCODE = '23503';
  END IF;

  NEW.plan_name_snapshot := v_plan_name;
  NEW.duration_months_snapshot := v_duration_months;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS gym_memberships_set_terms_snapshot ON public.gym_memberships;
CREATE TRIGGER gym_memberships_set_terms_snapshot
BEFORE INSERT OR UPDATE OF payment_id, site_id, owner_id, member_id, plan_id
ON public.gym_memberships
FOR EACH ROW
EXECUTE FUNCTION public.gym_set_membership_terms_snapshot();

REVOKE ALL ON FUNCTION public.gym_set_membership_terms_snapshot() FROM PUBLIC, anon, authenticated;
