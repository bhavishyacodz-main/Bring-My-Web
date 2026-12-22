-- Keep the refund-event foreign key indexed and make readiness match the
-- exact refund API and durable event contract used by the application.
CREATE INDEX IF NOT EXISTS billing_provider_refund_events_order_idx
  ON public.billing_provider_refund_events(billing_order_id);

CREATE OR REPLACE FUNCTION public.billing_commercial_schema_status()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path=''
AS $function$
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
    AND pg_catalog.to_regprocedure('public.complete_billing_order(text,text,bigint,text)') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.request_billing_refund(uuid,text,text)') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.review_billing_refund(uuid,text,text,uuid)') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.complete_billing_refund(uuid,text,bigint,uuid)') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.record_provider_refund_event(text,text,bigint,text)') IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name='billing_orders' AND column_name='offer_reserved'
    )
    AND EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name='billing_orders' AND column_name='checkout_claimed_until'
    )
    AND EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name='billing_payment_attempts' AND column_name='captured_payment_id'
    )
    AND EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name='billing_payment_captures' AND column_name='disposition'
    )
    AND EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name='billing_refund_requests' AND column_name='mobile_number'
    )
    AND EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name='billing_refund_requests' AND column_name='refund_window_eligible'
    )
    AND EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name='customer_plan_offers' AND column_name='reserved_count'
    )
    AND EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name='customer_plan_offers' AND column_name='redeemed_count'
    )
    AND EXISTS (
      SELECT 1 FROM pg_catalog.pg_trigger
      WHERE tgrelid='public.billing_orders'::regclass
        AND tgname='billing_orders_rebuild_entitlements_after_refund'
        AND NOT tgisinternal
    )
    AND pg_catalog.has_table_privilege('anon','public.billing_provider_refund_events','SELECT') IS FALSE
    AND pg_catalog.has_table_privilege('authenticated','public.billing_provider_refund_events','SELECT') IS FALSE
    AND pg_catalog.has_function_privilege('anon','public.record_provider_refund_event(text,text,bigint,text)','EXECUTE') IS FALSE
    AND pg_catalog.has_function_privilege('service_role','public.record_provider_refund_event(text,text,bigint,text)','EXECUTE');
$function$;

REVOKE ALL ON FUNCTION public.billing_commercial_schema_status() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.billing_commercial_schema_status() TO service_role;
