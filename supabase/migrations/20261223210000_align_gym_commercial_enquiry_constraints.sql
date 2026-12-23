-- Keep Gym's in-app enquiry mode valid through checkout and entitlement fulfilment.
-- The catalogue already supports in-app, but the billing-order and entitlement
-- snapshot constraints must accept the same immutable commercial-plan contract.

ALTER TABLE public.billing_orders
  DROP CONSTRAINT billing_orders_plan_snapshot_check;

ALTER TABLE public.billing_orders
  ADD CONSTRAINT billing_orders_plan_snapshot_check CHECK (
    storage_limit_mb > 0
    AND traffic_gb_per_30_days > 0
    AND (
      (
        enquiries_mode = 'limited'
        AND enquiries_per_30_days IS NOT NULL
        AND enquiries_per_30_days > 0
      )
      OR (
        enquiries_mode IN ('whatsapp-based', 'in-app')
        AND enquiries_per_30_days IS NULL
      )
    )
    AND support_tier IN ('standard', 'priority')
  );

ALTER TABLE public.site_publish_entitlements
  DROP CONSTRAINT site_publish_entitlements_commercial_snapshot_check;

ALTER TABLE public.site_publish_entitlements
  ADD CONSTRAINT site_publish_entitlements_commercial_snapshot_check CHECK (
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
      AND (
        (
          enquiries_mode = 'limited'
          AND enquiries_per_30_days IS NOT NULL
          AND enquiries_per_30_days > 0
        )
        OR (
          enquiries_mode IN ('whatsapp-based', 'in-app')
          AND enquiries_per_30_days IS NULL
        )
      )
      AND (booking_requests_per_30_days IS NULL OR booking_requests_per_30_days > 0)
      AND support_tier IN ('standard', 'priority')
    )
  );

-- Checkout readiness must fail closed if a future migration regresses any
-- layer of the commercial enquiry-mode contract.
CREATE OR REPLACE FUNCTION public.billing_commercial_schema_status()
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
        AND pg_catalog.pg_get_constraintdef(oid) LIKE '%in-app%'
    )
    AND EXISTS (
      SELECT 1 FROM pg_catalog.pg_constraint
      WHERE conrelid='public.billing_orders'::regclass
        AND conname='billing_orders_plan_snapshot_check'
        AND pg_catalog.pg_get_constraintdef(oid) LIKE '%in-app%'
    )
    AND EXISTS (
      SELECT 1 FROM pg_catalog.pg_constraint
      WHERE conrelid='public.commercial_plan_catalog'::regclass
        AND conname='commercial_plan_catalog_enquiries_check'
        AND pg_catalog.pg_get_constraintdef(oid) LIKE '%in-app%'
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

DO $verify$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid='public.billing_orders'::regclass
      AND conname='billing_orders_plan_snapshot_check'
      AND pg_catalog.pg_get_constraintdef(oid) LIKE '%in-app%'
  ) THEN
    RAISE EXCEPTION 'Billing orders do not accept in-app enquiries';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid='public.site_publish_entitlements'::regclass
      AND conname='site_publish_entitlements_commercial_snapshot_check'
      AND pg_catalog.pg_get_constraintdef(oid) LIKE '%in-app%'
  ) THEN
    RAISE EXCEPTION 'Publishing entitlements do not accept in-app enquiries';
  END IF;
  IF public.billing_commercial_schema_status() IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'Commercial lifecycle readiness failed after enquiry-mode alignment';
  END IF;
END;
$verify$;
