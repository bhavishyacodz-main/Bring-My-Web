-- Reconcile full provider refunds even when a delayed refund webhook arrives
-- before the matching capture webhook. Never expose this privileged RPC to clients.
CREATE OR REPLACE FUNCTION public.record_provider_refund_event(
  p_refund_id text,
  p_payment_id text,
  p_amount_paise bigint,
  p_currency text,
  p_approved_in_app boolean
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=''
AS $function$
DECLARE
  v_order public.billing_orders%ROWTYPE;
  v_existing public.billing_provider_refund_events%ROWTYPE;
  v_disposition text:='manual_review_required';
BEGIN
  IF p_refund_id IS NULL OR p_refund_id !~ '^rfnd_[A-Za-z0-9]{8,40}$'
    OR p_payment_id IS NULL OR p_payment_id !~ '^pay_[A-Za-z0-9]{8,40}$'
    OR p_amount_paise IS NULL OR p_amount_paise<1
    OR p_currency IS DISTINCT FROM 'INR' THEN
    RAISE EXCEPTION 'Invalid provider refund event' USING ERRCODE='22023';
  END IF;

  SELECT e.* INTO v_existing FROM public.billing_provider_refund_events e
  WHERE e.refund_id=p_refund_id FOR UPDATE;
  IF FOUND THEN
    IF v_existing.payment_id IS DISTINCT FROM p_payment_id
      OR v_existing.amount_paise IS DISTINCT FROM p_amount_paise
      OR v_existing.currency IS DISTINCT FROM p_currency THEN
      RAISE EXCEPTION 'Provider refund reference conflicts with an earlier event' USING ERRCODE='22023';
    END IF;
    RETURN v_existing.disposition;
  END IF;

  SELECT b.* INTO v_order FROM public.billing_orders b
  WHERE b.razorpay_payment_id=p_payment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Refund payment is not recognised' USING ERRCODE='P0002'; END IF;

  IF p_amount_paise=v_order.amount_due_inr::bigint*100
    AND v_order.status IN ('pending','paid','refunded') THEN
    IF v_order.status IN ('pending','paid') THEN
      UPDATE public.billing_orders SET status='refunded',updated_at=pg_catalog.now()
      WHERE id=v_order.id;
    END IF;
    DELETE FROM public.site_publish_entitlements
    WHERE payment_reference=p_payment_id AND owner_id=v_order.owner_id AND starts_at>=pg_catalog.now();
    UPDATE public.site_publish_entitlements SET expires_at=pg_catalog.now()
    WHERE payment_reference=p_payment_id AND owner_id=v_order.owner_id
      AND starts_at<pg_catalog.now() AND expires_at>pg_catalog.now();

    UPDATE public.billing_refund_requests
    SET status='completed',
      refund_reference=p_refund_id,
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

CREATE OR REPLACE FUNCTION public.record_provider_refund_event(
  p_refund_id text,p_payment_id text,p_amount_paise bigint,p_currency text
)
RETURNS text
LANGUAGE sql
SECURITY DEFINER
SET search_path=''
AS $function$
  SELECT public.record_provider_refund_event(p_refund_id,p_payment_id,p_amount_paise,p_currency,false);
$function$;
REVOKE ALL ON FUNCTION public.record_provider_refund_event(text,text,bigint,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_provider_refund_event(text,text,bigint,text) TO service_role;
