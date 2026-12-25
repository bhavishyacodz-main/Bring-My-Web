-- Search payment history with stable server-side pagination and owner/site isolation.
-- The owner/site predicate is explicit because this SECURITY DEFINER function bypasses RLS.
DROP FUNCTION IF EXISTS public.gym_payment_search_ids(uuid,text);

DROP FUNCTION IF EXISTS public.gym_payment_search_ids(uuid,text,integer,integer);

CREATE FUNCTION public.gym_payment_search_ids(
  p_site_id uuid,
  p_query text,
  p_offset integer DEFAULT 0,
  p_limit integer DEFAULT 50,
  p_status text DEFAULT NULL,
  p_payment_method text DEFAULT NULL,
  p_from date DEFAULT NULL,
  p_to date DEFAULT NULL,
  p_member_id uuid DEFAULT NULL,
  p_reference uuid DEFAULT NULL,
  p_member_name text DEFAULT NULL,
  p_plan_name text DEFAULT NULL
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
     OR pg_catalog.char_length(v_term) NOT BETWEEN 1 AND 80
     OR p_offset IS NULL OR p_offset < 0
     OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100
     OR (p_status IS NOT NULL AND p_status NOT IN ('paid','pending','cancelled'))
     OR (p_payment_method IS NOT NULL AND p_payment_method NOT IN ('cash','upi','bank','other'))
     OR (p_from IS NOT NULL AND p_to IS NOT NULL AND p_from > p_to)
     OR (p_member_name IS NOT NULL AND pg_catalog.char_length(pg_catalog.btrim(p_member_name)) NOT BETWEEN 1 AND 80)
     OR (p_plan_name IS NOT NULL AND pg_catalog.char_length(pg_catalog.btrim(p_plan_name)) NOT BETWEEN 1 AND 80) THEN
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
    AND (p_status IS NULL OR payment.status = p_status)
    AND (p_payment_method IS NULL OR payment.payment_method = p_payment_method)
    AND (p_member_id IS NULL OR payment.member_id = p_member_id)
    AND (p_reference IS NULL OR payment.id = p_reference)
    AND (
      (payment.status = 'paid'
        AND (p_from IS NULL OR payment.paid_at >= (p_from::timestamp AT TIME ZONE 'Asia/Kolkata'))
        AND (p_to IS NULL OR payment.paid_at < ((p_to + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')))
      OR (payment.status = 'cancelled'
        AND (p_from IS NULL OR payment.cancelled_at >= (p_from::timestamp AT TIME ZONE 'Asia/Kolkata'))
        AND (p_to IS NULL OR payment.cancelled_at < ((p_to + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')))
      OR (payment.status = 'pending'
        AND (p_from IS NULL OR payment.created_at >= (p_from::timestamp AT TIME ZONE 'Asia/Kolkata'))
        AND (p_to IS NULL OR payment.created_at < ((p_to + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')))
    )
    AND (p_member_name IS NULL OR pg_catalog.strpos(pg_catalog.lower(member.name),pg_catalog.lower(pg_catalog.btrim(p_member_name))) > 0)
    AND (p_plan_name IS NULL OR pg_catalog.strpos(pg_catalog.lower(plan.name),pg_catalog.lower(pg_catalog.btrim(p_plan_name))) > 0)
    AND (
      pg_catalog.strpos(pg_catalog.lower(member.name), v_term) > 0
      OR pg_catalog.strpos(pg_catalog.lower(COALESCE(member.whatsapp_number, '')), v_term) > 0
      OR pg_catalog.strpos(pg_catalog.lower(COALESCE(member.email, '')), v_term) > 0
      OR pg_catalog.strpos(pg_catalog.lower(plan.name), v_term) > 0
      OR pg_catalog.strpos(pg_catalog.lower(COALESCE(payment.plan_name_snapshot, '')), v_term) > 0
      OR pg_catalog.strpos(pg_catalog.lower(COALESCE(payment.note, '')), v_term) > 0
      OR pg_catalog.strpos(pg_catalog.lower(payment.payment_method), v_term) > 0
      OR pg_catalog.strpos(pg_catalog.lower(payment.status), v_term) > 0
      OR pg_catalog.strpos(payment.amount_inr::text, v_term) > 0
      OR pg_catalog.strpos(payment.id::text, v_term) > 0
    )
  ORDER BY payment.created_at DESC, payment.id DESC
  LIMIT p_limit OFFSET p_offset;
END;
$function$;

REVOKE ALL ON FUNCTION public.gym_payment_search_ids(uuid,text,integer,integer,text,text,date,date,uuid,uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gym_payment_search_ids(uuid,text,integer,integer,text,text,date,date,uuid,uuid,text,text) TO authenticated;

-- Preserve the legacy four-argument call shape as a narrow wrapper. PostgreSQL
-- defaults do not create a four-argument overload, so the compatibility grant
-- must refer to a real function signature.
CREATE FUNCTION public.gym_payment_search_ids(
  p_site_id uuid, p_query text, p_offset integer, p_limit integer
)
RETURNS TABLE(payment_id uuid)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
  SELECT * FROM public.gym_payment_search_ids(
    p_site_id, p_query, p_offset, p_limit,
    NULL::text, NULL::text, NULL::date, NULL::date,
    NULL::uuid, NULL::uuid, NULL::text, NULL::text
  );
$function$;
REVOKE ALL ON FUNCTION public.gym_payment_search_ids(uuid,text,integer,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gym_payment_search_ids(uuid,text,integer,integer) TO authenticated;


-- Financial totals are calculated over exactly the same server-side filters as
-- the payment list, not over the currently loaded page in the browser.
CREATE OR REPLACE FUNCTION public.gym_payment_filtered_summary_readonly(
  p_site_id uuid,
  p_status text DEFAULT NULL,
  p_payment_method text DEFAULT NULL,
  p_from date DEFAULT NULL,
  p_to date DEFAULT NULL,
  p_member_id uuid DEFAULT NULL,
  p_reference uuid DEFAULT NULL,
  p_member_name text DEFAULT NULL,
  p_plan_name text DEFAULT NULL,
  p_query text DEFAULT NULL
)
RETURNS TABLE(
  total_count bigint,
  paid_total_inr bigint,
  pending_total_inr bigint,
  cancelled_total_inr bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_owner uuid := auth.uid();
BEGIN
  IF v_owner IS NULL OR p_site_id IS NULL
     OR (p_status IS NOT NULL AND p_status NOT IN ('paid','pending','cancelled'))
     OR (p_payment_method IS NOT NULL AND p_payment_method NOT IN ('cash','upi','bank','other'))
     OR (p_from IS NOT NULL AND p_to IS NOT NULL AND p_from > p_to)
     OR (p_member_name IS NOT NULL AND pg_catalog.char_length(pg_catalog.btrim(p_member_name)) NOT BETWEEN 1 AND 80)
     OR (p_plan_name IS NOT NULL AND pg_catalog.char_length(pg_catalog.btrim(p_plan_name)) NOT BETWEEN 1 AND 80)
     OR (p_query IS NOT NULL AND pg_catalog.char_length(pg_catalog.btrim(p_query)) NOT BETWEEN 1 AND 80) THEN
    RAISE EXCEPTION 'Invalid payment summary filters' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.sites site
    WHERE site.id = p_site_id AND site.user_id = v_owner
      AND site.template_id = 'tpl_gym_membership_manager_v1'
  ) THEN
    RAISE EXCEPTION 'Gym workspace not found' USING ERRCODE = 'P0002';
  END IF;

  RETURN QUERY
  SELECT
    pg_catalog.count(*)::bigint,
    COALESCE(pg_catalog.sum(payment.amount_inr) FILTER (WHERE payment.status = 'paid'),0)::bigint,
    COALESCE(pg_catalog.sum(payment.amount_inr) FILTER (WHERE payment.status = 'pending'),0)::bigint,
    COALESCE(pg_catalog.sum(payment.amount_inr) FILTER (WHERE payment.status = 'cancelled'),0)::bigint
  FROM public.gym_payments payment
  JOIN public.gym_members member
    ON member.id = payment.member_id AND member.site_id = payment.site_id AND member.owner_id = payment.owner_id
  JOIN public.gym_membership_plans plan
    ON plan.id = payment.plan_id AND plan.site_id = payment.site_id AND plan.owner_id = payment.owner_id
  WHERE payment.site_id = p_site_id
    AND payment.owner_id = v_owner
    AND (p_status IS NULL OR payment.status = p_status)
    AND (p_payment_method IS NULL OR payment.payment_method = p_payment_method)
    AND (p_member_id IS NULL OR payment.member_id = p_member_id)
    AND (p_reference IS NULL OR payment.id = p_reference)
    AND (
      (payment.status = 'paid'
        AND (p_from IS NULL OR payment.paid_at >= (p_from::timestamp AT TIME ZONE 'Asia/Kolkata'))
        AND (p_to IS NULL OR payment.paid_at < ((p_to + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')))
      OR (payment.status = 'cancelled'
        AND (p_from IS NULL OR payment.cancelled_at >= (p_from::timestamp AT TIME ZONE 'Asia/Kolkata'))
        AND (p_to IS NULL OR payment.cancelled_at < ((p_to + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')))
      OR (payment.status = 'pending'
        AND (p_from IS NULL OR payment.created_at >= (p_from::timestamp AT TIME ZONE 'Asia/Kolkata'))
        AND (p_to IS NULL OR payment.created_at < ((p_to + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')))
    )
    AND (p_member_name IS NULL OR pg_catalog.strpos(pg_catalog.lower(member.name),pg_catalog.lower(pg_catalog.btrim(p_member_name))) > 0)
    AND (p_plan_name IS NULL OR pg_catalog.strpos(pg_catalog.lower(plan.name),pg_catalog.lower(pg_catalog.btrim(p_plan_name))) > 0)
    AND (p_query IS NULL OR (
      pg_catalog.strpos(pg_catalog.lower(member.name),pg_catalog.lower(pg_catalog.btrim(p_query))) > 0
      OR pg_catalog.strpos(pg_catalog.lower(COALESCE(member.whatsapp_number,'')),pg_catalog.lower(pg_catalog.btrim(p_query))) > 0
      OR pg_catalog.strpos(pg_catalog.lower(COALESCE(member.email,'')),pg_catalog.lower(pg_catalog.btrim(p_query))) > 0
      OR pg_catalog.strpos(pg_catalog.lower(plan.name),pg_catalog.lower(pg_catalog.btrim(p_query))) > 0
      OR pg_catalog.strpos(pg_catalog.lower(COALESCE(payment.plan_name_snapshot,'')),pg_catalog.lower(pg_catalog.btrim(p_query))) > 0
      OR pg_catalog.strpos(pg_catalog.lower(COALESCE(payment.note,'')),pg_catalog.lower(pg_catalog.btrim(p_query))) > 0
      OR pg_catalog.strpos(pg_catalog.lower(payment.payment_method),pg_catalog.lower(pg_catalog.btrim(p_query))) > 0
      OR pg_catalog.strpos(pg_catalog.lower(payment.status),pg_catalog.lower(pg_catalog.btrim(p_query))) > 0
      OR pg_catalog.strpos(payment.amount_inr::text,pg_catalog.btrim(p_query)) > 0
      OR pg_catalog.strpos(payment.id::text,pg_catalog.lower(pg_catalog.btrim(p_query))) > 0
    ));
END;
$function$;

REVOKE ALL ON FUNCTION public.gym_payment_filtered_summary_readonly(uuid,text,text,date,date,uuid,uuid,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gym_payment_filtered_summary_readonly(uuid,text,text,date,date,uuid,uuid,text,text,text) TO authenticated;
