-- Keep entitlement snapshot validation template-agnostic.
-- New templates inherit the same structural contract without requiring another
-- hand-maintained template-ID allowlist in a CHECK constraint.
ALTER TABLE public.site_publish_entitlements
  DROP CONSTRAINT IF EXISTS site_publish_entitlements_commercial_snapshot_check;

ALTER TABLE public.site_publish_entitlements
  ADD CONSTRAINT site_publish_entitlements_commercial_snapshot_check
  CHECK (
    (
      source = 'complimentary'
      AND plan_template_id IS NULL
      AND plan_duration_days IS NULL
      AND price_paid_inr IS NULL
      AND storage_limit_mb IS NULL
      AND traffic_gb_per_30_days IS NULL
      AND products_or_services_limit IS NULL
      AND courses_limit IS NULL
      AND faculty_limit IS NULL
      AND vehicles_limit IS NULL
      AND drivers_limit IS NULL
      AND enquiries_per_30_days IS NULL
      AND enquiries_mode IS NULL
      AND booking_requests_per_30_days IS NULL
      AND support_tier IS NULL
    )
    OR
    (
      source = 'payment'
      AND plan_template_id IS NOT NULL
      AND plan_duration_days = ANY (ARRAY[7, 30, 90, 180, 365])
      AND price_paid_inr > 0
      AND storage_limit_mb > 0
      AND traffic_gb_per_30_days > 0
      AND (products_or_services_limit IS NULL OR products_or_services_limit > 0)
      AND (courses_limit IS NULL OR courses_limit > 0)
      AND (faculty_limit IS NULL OR faculty_limit > 0)
      AND (vehicles_limit IS NULL OR vehicles_limit > 0)
      AND (drivers_limit IS NULL OR drivers_limit > 0)
      AND (enquiries_per_30_days IS NULL OR enquiries_per_30_days > 0)
      AND enquiries_mode = ANY (ARRAY['limited', 'whatsapp-based'])
      AND (booking_requests_per_30_days IS NULL OR booking_requests_per_30_days > 0)
      AND support_tier = ANY (ARRAY['standard', 'priority'])
    )
  );

DO $verify$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.site_publish_entitlements'::regclass
      AND conname = 'site_publish_entitlements_commercial_snapshot_check'
  ) THEN
    RAISE EXCEPTION 'Generic commercial entitlement snapshot constraint was not installed';
  END IF;
  IF pg_get_constraintdef((
    SELECT oid FROM pg_constraint
    WHERE conrelid = 'public.site_publish_entitlements'::regclass
      AND conname = 'site_publish_entitlements_commercial_snapshot_check'
  )) LIKE '%tpl_gym_membership_manager_v1%' THEN
    RAISE EXCEPTION 'Commercial entitlement snapshot constraint must not enumerate template IDs';
  END IF;
END;
$verify$;

-- Checkout readiness must include the delivery and reconciliation infrastructure,
-- not merely the presence of billing tables and RPCs.
ALTER FUNCTION public.billing_commercial_schema_status()
  RENAME TO billing_commercial_schema_status_base;

REVOKE ALL ON FUNCTION public.billing_commercial_schema_status_base() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.billing_commercial_schema_status_base() FROM anon;
REVOKE ALL ON FUNCTION public.billing_commercial_schema_status_base() FROM authenticated;

-- Refresh the renamed readiness base against the current provider-refund RPC
-- signatures. The earlier four-argument function was retired when refund
-- reconciliation began resolving through durable Razorpay payment attempts.
CREATE OR REPLACE FUNCTION public.billing_commercial_schema_status_base()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $base$
  SELECT
    pg_catalog.to_regclass('public.billing_orders') IS NOT NULL
    AND pg_catalog.to_regclass('public.billing_payment_attempts') IS NOT NULL
    AND pg_catalog.to_regclass('public.billing_payment_captures') IS NOT NULL
    AND pg_catalog.to_regclass('public.billing_refund_requests') IS NOT NULL
    AND pg_catalog.to_regclass('public.billing_provider_refund_events') IS NOT NULL
    AND pg_catalog.to_regclass('public.site_publish_entitlements') IS NOT NULL
    AND pg_catalog.to_regclass('public.customer_plan_offers') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.create_billing_order(uuid,integer,uuid)') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.claim_billing_order_checkout(uuid)') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.attach_razorpay_order(uuid,text)') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.fail_billing_order(uuid,text)') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.replace_failed_razorpay_billing_order(uuid,text,text,integer,boolean)') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.extend_billing_checkout_expiry(uuid,text,text,integer,boolean)') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.complete_billing_order(text,text,bigint,text)') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.request_billing_refund(uuid,text,text)') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.review_billing_refund(uuid,text,text,uuid)') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.complete_billing_refund(uuid,text,bigint,uuid)') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.record_provider_refund_event(text,text,bigint,text,boolean)') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.record_provider_refund_event(text,text,text,bigint,text,boolean)') IS NOT NULL
    AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='billing_orders' AND column_name='offer_reserved')
    AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='billing_orders' AND column_name='checkout_claimed_until')
    AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='billing_payment_attempts' AND column_name='captured_payment_id')
    AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='billing_refund_requests' AND column_name='mobile_number')
    AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='billing_refund_requests' AND column_name='refund_window_eligible')
    AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='billing_payment_captures' AND column_name='disposition')
    AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='customer_plan_offers' AND column_name='reserved_count')
    AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='customer_plan_offers' AND column_name='redeemed_count')
    AND EXISTS (
      SELECT 1 FROM pg_catalog.pg_trigger
      WHERE tgrelid='public.billing_orders'::regclass
        AND tgname='billing_orders_rebuild_entitlements_after_refund'
        AND NOT tgisinternal
    )
    AND pg_catalog.has_table_privilege('anon','public.billing_provider_refund_events','SELECT') IS FALSE
    AND pg_catalog.has_table_privilege('authenticated','public.billing_provider_refund_events','SELECT') IS FALSE
    AND pg_catalog.has_function_privilege('anon','public.record_provider_refund_event(text,text,bigint,text,boolean)','EXECUTE') IS FALSE
    AND pg_catalog.has_function_privilege('anon','public.record_provider_refund_event(text,text,text,bigint,text,boolean)','EXECUTE') IS FALSE
    AND pg_catalog.has_function_privilege('service_role','public.record_provider_refund_event(text,text,text,bigint,text,boolean)','EXECUTE');
$base$;

CREATE FUNCTION public.billing_commercial_schema_status()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT public.billing_commercial_schema_status_base()
    AND EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name='billing_payment_attempts'
        AND column_name='last_reconciled_at'
    )
    AND EXISTS (
      SELECT 1 FROM pg_catalog.pg_trigger
      WHERE tgrelid='public.billing_orders'::regclass
        AND tgname='billing_orders_publish_paid_site'
        AND NOT tgisinternal
    )
    AND pg_catalog.to_regprocedure('public.publish_paid_site_snapshot(uuid)') IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM pg_catalog.pg_constraint
      WHERE conrelid='public.site_publish_entitlements'::regclass
        AND conname='site_publish_entitlements_commercial_snapshot_check'
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.commercial_plan_catalog p
      LEFT JOIN public.site_template_registry t ON t.template_id=p.template_id
      WHERE p.is_active
        AND (t.template_id IS NULL OR t.publication_status <> 'published')
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.site_template_registry t
      WHERE t.publication_status='published'
        AND NOT EXISTS (
          SELECT 1 FROM public.commercial_plan_catalog p
          WHERE p.template_id=t.template_id AND p.is_active
        )
    );
$function$;

REVOKE ALL ON FUNCTION public.billing_commercial_schema_status() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.billing_commercial_schema_status() FROM anon;
REVOKE ALL ON FUNCTION public.billing_commercial_schema_status() FROM authenticated;
GRANT EXECUTE ON FUNCTION public.billing_commercial_schema_status() TO service_role;

DO $readiness$
BEGIN
  IF public.billing_commercial_schema_status() IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'Commercial lifecycle release gate is not ready';
  END IF;
END;
$readiness$;
