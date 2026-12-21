-- Atomic owner audit records for first-launch refund decisions and completion.
-- The actor is supplied only by the owner-authenticated server route.

DROP FUNCTION public.review_billing_refund(uuid,text,text);
CREATE FUNCTION public.review_billing_refund(
  p_refund_request_id uuid,
  p_decision text,
  p_review_note text,
  p_actor_id uuid
)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE
  v_request public.billing_refund_requests%ROWTYPE;
BEGIN
  IF p_refund_request_id IS NULL OR p_actor_id IS NULL
    OR p_decision IS NULL OR p_decision NOT IN('approved','rejected')
    OR pg_catalog.char_length(COALESCE(p_review_note,''))>1000 THEN
    RAISE EXCEPTION 'Invalid refund review decision' USING ERRCODE='22023';
  END IF;
  SELECT r.* INTO v_request FROM public.billing_refund_requests r
  WHERE r.id=p_refund_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Refund request is unavailable' USING ERRCODE='P0002'; END IF;
  IF v_request.status<>'pending' THEN
    RAISE EXCEPTION 'Refund request has already been reviewed' USING ERRCODE='55000';
  END IF;
  UPDATE public.billing_refund_requests SET status=p_decision,
    review_note=NULLIF(pg_catalog.btrim(p_review_note),''),
    reviewed_at=pg_catalog.now()
  WHERE id=p_refund_request_id;
  INSERT INTO public.owner_audit_logs(actor_id,action,target_type,target_id,reason,metadata)
  VALUES(
    p_actor_id,'billing_refund.'||p_decision,'billing_refund_request',p_refund_request_id::text,
    CASE WHEN pg_catalog.btrim(COALESCE(p_review_note,''))=''
      THEN 'Owner reviewed customer refund request'
      ELSE pg_catalog.btrim(p_review_note) END,
    pg_catalog.jsonb_build_object('owner_id',v_request.owner_id,'billing_order_id',v_request.billing_order_id,
      'amount_inr',v_request.amount_inr,'decision',p_decision)
  );
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.review_billing_refund(uuid,text,text,uuid)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.review_billing_refund(uuid,text,text,uuid)
  TO service_role;

DROP FUNCTION public.complete_billing_refund(uuid,text,bigint);
CREATE FUNCTION public.complete_billing_refund(
  p_refund_request_id uuid,
  p_refund_reference text,
  p_amount_paise bigint,
  p_actor_id uuid
)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE
  v_request public.billing_refund_requests%ROWTYPE;
  v_order public.billing_orders%ROWTYPE;
BEGIN
  IF p_refund_request_id IS NULL OR p_actor_id IS NULL OR p_refund_reference IS NULL
    OR pg_catalog.char_length(p_refund_reference) NOT BETWEEN 4 AND 200
    OR p_amount_paise IS NULL OR p_amount_paise<1 THEN
    RAISE EXCEPTION 'Invalid completed refund details' USING ERRCODE='22023';
  END IF;
  SELECT r.* INTO v_request FROM public.billing_refund_requests r
  WHERE r.id=p_refund_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Refund request is unavailable' USING ERRCODE='P0002'; END IF;
  IF v_request.status='completed' THEN
    IF v_request.refund_reference IS DISTINCT FROM p_refund_reference
      OR v_request.amount_inr*100::bigint IS DISTINCT FROM p_amount_paise THEN
      RAISE EXCEPTION 'A different refund is already recorded' USING ERRCODE='22023';
    END IF;
    RETURN true;
  END IF;
  IF v_request.status<>'approved' OR v_request.amount_inr*100::bigint IS DISTINCT FROM p_amount_paise THEN
    RAISE EXCEPTION 'Refund does not match an approved full refund request' USING ERRCODE='22023';
  END IF;
  SELECT b.* INTO v_order FROM public.billing_orders b
  WHERE b.id=v_request.billing_order_id FOR UPDATE;
  IF NOT FOUND OR v_order.status<>'paid' THEN
    RAISE EXCEPTION 'The original payment is no longer refundable' USING ERRCODE='P0001';
  END IF;
  UPDATE public.billing_refund_requests SET status='completed',
    refund_reference=p_refund_reference,completed_at=pg_catalog.now()
  WHERE id=p_refund_request_id;
  UPDATE public.billing_orders SET status='refunded',updated_at=pg_catalog.now()
  WHERE id=v_order.id;
  DELETE FROM public.site_publish_entitlements
  WHERE payment_reference=v_order.razorpay_payment_id AND owner_id=v_order.owner_id
    AND starts_at>=pg_catalog.now();
  UPDATE public.site_publish_entitlements SET expires_at=pg_catalog.now()
  WHERE payment_reference=v_order.razorpay_payment_id AND owner_id=v_order.owner_id
    AND starts_at<pg_catalog.now();
  INSERT INTO public.owner_audit_logs(actor_id,action,target_type,target_id,reason,metadata)
  VALUES(
    p_actor_id,'billing_refund.completed','billing_refund_request',p_refund_request_id::text,
    'Owner recorded manually processed provider refund',
    pg_catalog.jsonb_build_object('owner_id',v_request.owner_id,'billing_order_id',v_order.id,
      'amount_inr',v_request.amount_inr,'provider_reference',p_refund_reference)
  );
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.complete_billing_refund(uuid,text,bigint,uuid)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.complete_billing_refund(uuid,text,bigint,uuid)
  TO service_role;
