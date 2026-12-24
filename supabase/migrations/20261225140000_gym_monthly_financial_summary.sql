-- Report current-month collected revenue and pending amount separately from lifetime totals.
DROP FUNCTION IF EXISTS public.gym_dashboard_financial_summary_readonly(uuid);

CREATE FUNCTION public.gym_dashboard_financial_summary_readonly(p_site_id uuid)
RETURNS TABLE (
  paid_total_inr bigint,
  paid_month_total_inr bigint,
  paid_count bigint,
  pending_total_inr bigint,
  pending_count bigint,
  total_payment_count bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_owner uuid := auth.uid();
  v_now timestamptz := pg_catalog.now();
  v_month_start timestamptz := pg_catalog.date_trunc('month', v_now AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata';
  v_next_month_start timestamptz := (pg_catalog.date_trunc('month', v_now AT TIME ZONE 'Asia/Kolkata') + interval '1 month') AT TIME ZONE 'Asia/Kolkata';
BEGIN
  IF v_owner IS NULL OR p_site_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.sites s
    WHERE s.id = p_site_id AND s.user_id = v_owner
      AND s.template_id = 'tpl_gym_membership_manager_v1'
  ) THEN
    RAISE EXCEPTION 'Gym workspace not found' USING ERRCODE = 'P0002';
  END IF;

  RETURN QUERY
  SELECT
    COALESCE(pg_catalog.sum(p.amount_inr) FILTER (WHERE p.status = 'paid'), 0)::bigint,
    COALESCE(pg_catalog.sum(p.amount_inr) FILTER (
      WHERE p.status = 'paid' AND p.paid_at >= v_month_start AND p.paid_at < v_next_month_start
    ), 0)::bigint,
    pg_catalog.count(*) FILTER (WHERE p.status = 'paid'),
    COALESCE(pg_catalog.sum(p.amount_inr) FILTER (WHERE p.status = 'pending'), 0)::bigint,
    pg_catalog.count(*) FILTER (WHERE p.status = 'pending'),
    pg_catalog.count(*)
  FROM public.gym_payments p
  WHERE p.site_id = p_site_id AND p.owner_id = v_owner;
END;
$function$;

REVOKE ALL ON FUNCTION public.gym_dashboard_financial_summary_readonly(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gym_dashboard_financial_summary_readonly(uuid) TO authenticated;
