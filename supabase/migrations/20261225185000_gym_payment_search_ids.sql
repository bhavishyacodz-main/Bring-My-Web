-- Search payment history across the member, plan, payment note and payment reference.
-- The owner/site predicate is explicit because this SECURITY DEFINER function bypasses RLS.
CREATE OR REPLACE FUNCTION public.gym_payment_search_ids(
  p_site_id uuid,
  p_query text
)
RETURNS TABLE(payment_id uuid)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_owner uuid := auth.uid();
  v_term text := pg_catalog.lower(pg_catalog.btrim(p_query));
BEGIN
  IF v_owner IS NULL OR p_site_id IS NULL OR v_term IS NULL
     OR pg_catalog.char_length(v_term) NOT BETWEEN 1 AND 80 THEN
    RAISE EXCEPTION 'Invalid payment search' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.sites site
    WHERE site.id = p_site_id AND site.user_id = v_owner
      AND site.template_id = 'tpl_gym_membership_manager_v1'
  ) THEN
    RAISE EXCEPTION 'Gym workspace not found' USING ERRCODE = 'P0002';
  END IF;

  RETURN QUERY
  SELECT payment.id
  FROM public.gym_payments payment
  JOIN public.gym_members member
    ON member.id = payment.member_id
   AND member.site_id = payment.site_id
   AND member.owner_id = payment.owner_id
  JOIN public.gym_membership_plans plan
    ON plan.id = payment.plan_id
   AND plan.site_id = payment.site_id
   AND plan.owner_id = payment.owner_id
  WHERE payment.site_id = p_site_id
    AND payment.owner_id = v_owner
    AND (
      pg_catalog.strpos(pg_catalog.lower(member.name), v_term) > 0
      OR pg_catalog.strpos(pg_catalog.lower(plan.name), v_term) > 0
      OR pg_catalog.strpos(pg_catalog.lower(COALESCE(payment.note, '')), v_term) > 0
      OR pg_catalog.strpos(payment.id::text, v_term) > 0
    )
  ORDER BY payment.created_at DESC, payment.id DESC
  LIMIT 1001;
END;
$function$;

REVOKE ALL ON FUNCTION public.gym_payment_search_ids(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gym_payment_search_ids(uuid,text) TO authenticated;
