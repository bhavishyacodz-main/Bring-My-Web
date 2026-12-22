-- Track whether a processed refund followed the in-app approval workflow.
-- Provider-confirmed refunds outside that workflow revoke entitlement, complete
-- the factual refund record, and remain flagged for owner review.
CREATE OR REPLACE FUNCTION public.record_provider_refund_event(
  p_refund_id text,p_payment_id text,p_amount_paise bigint,p_currency text,p_approved_in_app boolean
)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
DECLARE v_order public.billing_orders%ROWTYPE; v_existing public.billing_provider_refund_events%ROWTYPE;
  v_disposition text:='manual_review_required';
BEGIN
  IF p_refund_id IS NULL OR p_refund_id !~ '^rfnd_[A-Za-z0-9]{8,40}$'
    OR p_payment_id IS NULL OR p_payment_id !~ '^pay_[A-Za-z0-9]{8,40}$'
    OR p_amount_paise IS NULL OR p_amount_paise<1 OR p_currency IS DISTINCT FROM 'INR' THEN
    RAISE EXCEPTION 'Invalid provider refund event' USING ERRCODE='22023';
  END IF;
  SELECT e.* INTO v_existing FROM public.billing_provider_refund_events e WHERE e.refund_id=p_refund_id FOR UPDATE;
  IF FOUND THEN
    IF v_existing.payment_id IS DISTINCT FROM p_payment_id OR v_existing.amount_paise IS DISTINCT FROM p_amount_paise
      OR v_existing.currency IS DISTINCT FROM p_currency THEN
      RAISE EXCEPTION 'Provider refund reference conflicts with an earlier event' USING ERRCODE='22023';
    END IF;
    RETURN v_existing.disposition;
  END IF;
  SELECT b.* INTO v_order FROM public.billing_orders b WHERE b.razorpay_payment_id=p_payment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Refund payment is not recognised' USING ERRCODE='P0002'; END IF;
  IF p_amount_paise=v_order.amount_due_inr::bigint*100 AND v_order.status IN ('paid','refunded') THEN
    IF v_order.status='paid' THEN
      UPDATE public.billing_orders SET status='refunded',updated_at=pg_catalog.now() WHERE id=v_order.id;
    END IF;
    DELETE FROM public.site_publish_entitlements
      WHERE payment_reference=p_payment_id AND owner_id=v_order.owner_id AND starts_at>=pg_catalog.now();
    UPDATE public.site_publish_entitlements SET expires_at=pg_catalog.now()
      WHERE payment_reference=p_payment_id AND owner_id=v_order.owner_id
        AND starts_at<pg_catalog.now() AND expires_at>pg_catalog.now();
    UPDATE public.billing_refund_requests
    SET status='completed',refund_reference=p_refund_id,
      completed_at=COALESCE(completed_at,pg_catalog.now()),
      reviewed_at=COALESCE(reviewed_at,pg_catalog.now()),
      review_note=CASE WHEN p_approved_in_app IS TRUE THEN review_note
        ELSE pg_catalog.left(COALESCE(NULLIF(review_note,'')||E'\n','')||
          'Provider confirmed a full refund outside the in-app approval workflow; owner review is required.',2000) END
    WHERE billing_order_id=v_order.id AND status IS DISTINCT FROM 'completed';
    v_disposition:=CASE WHEN p_approved_in_app IS TRUE THEN 'reconciled' ELSE 'manual_review_required' END;
  END IF;
  INSERT INTO public.billing_provider_refund_events(refund_id,payment_id,billing_order_id,amount_paise,currency,disposition)
  VALUES(p_refund_id,p_payment_id,v_order.id,p_amount_paise,p_currency,v_disposition);
  RETURN v_disposition;
END;
$function$;
REVOKE ALL ON FUNCTION public.record_provider_refund_event(text,text,bigint,text,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_provider_refund_event(text,text,bigint,text,boolean) TO service_role;

CREATE OR REPLACE FUNCTION public.record_provider_refund_event(p_refund_id text,p_payment_id text,p_amount_paise bigint,p_currency text)
RETURNS text LANGUAGE sql SECURITY DEFINER SET search_path=''
AS $function$
  SELECT public.record_provider_refund_event(p_refund_id,p_payment_id,p_amount_paise,p_currency,false);
$function$;
REVOKE ALL ON FUNCTION public.record_provider_refund_event(text,text,bigint,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_provider_refund_event(text,text,bigint,text) TO service_role;

CREATE OR REPLACE FUNCTION public.billing_commercial_schema_status()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $function$
  SELECT pg_catalog.to_regclass('public.billing_orders') IS NOT NULL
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
    AND pg_catalog.to_regprocedure('public.extend_billing_checkout_expiry(uuid,text,text,integer,boolean)') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.complete_billing_order(text,text,bigint,text)') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.request_billing_refund(uuid,text,text)') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.review_billing_refund(uuid,text,text,uuid)') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.complete_billing_refund(uuid,text,bigint,uuid)') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.record_provider_refund_event(text,text,bigint,text,boolean)') IS NOT NULL
    AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='billing_orders' AND column_name='offer_reserved')
    AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='billing_orders' AND column_name='checkout_claimed_until')
    AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='billing_payment_attempts' AND column_name='captured_payment_id')
    AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='billing_payment_captures' AND column_name='disposition')
    AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='billing_refund_requests' AND column_name='mobile_number')
    AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='billing_refund_requests' AND column_name='refund_window_eligible')
    AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='customer_plan_offers' AND column_name='reserved_count')
    AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='customer_plan_offers' AND column_name='redeemed_count')
    AND EXISTS(SELECT 1 FROM pg_catalog.pg_trigger WHERE tgrelid='public.billing_orders'::regclass
      AND tgname='billing_orders_rebuild_entitlements_after_refund' AND NOT tgisinternal)
    AND pg_catalog.has_table_privilege('anon','public.billing_provider_refund_events','SELECT') IS FALSE
    AND pg_catalog.has_table_privilege('authenticated','public.billing_provider_refund_events','SELECT') IS FALSE
    AND pg_catalog.has_function_privilege('anon','public.record_provider_refund_event(text,text,bigint,text,boolean)','EXECUTE') IS FALSE
    AND pg_catalog.has_function_privilege('service_role','public.record_provider_refund_event(text,text,bigint,text,boolean)','EXECUTE');
$function$;
REVOKE ALL ON FUNCTION public.billing_commercial_schema_status() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.billing_commercial_schema_status() TO service_role;
