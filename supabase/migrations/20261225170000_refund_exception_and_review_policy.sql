-- Complete the first-launch refund policy: allow exceptional late requests,
-- require auditable reasons for rejection/late approval, and preserve retry recovery.
CREATE OR REPLACE FUNCTION public.request_billing_refund(
  p_billing_order_id uuid,p_reason text,p_mobile_number text
)
RETURNS TABLE(refund_request_id uuid,status text,amount_inr integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE
  v_owner_id uuid:=auth.uid();
  v_order public.billing_orders%ROWTYPE;
  v_request public.billing_refund_requests%ROWTYPE;
  v_digits text;
  v_phone text;
  v_eligible boolean;
BEGIN
  IF v_owner_id IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
  IF p_billing_order_id IS NULL OR p_reason IS NULL
    OR pg_catalog.char_length(pg_catalog.btrim(p_reason)) NOT BETWEEN 10 AND 1000 THEN
    RAISE EXCEPTION 'Provide a refund reason between 10 and 1,000 characters' USING ERRCODE='22023';
  END IF;
  IF p_mobile_number IS NULL OR pg_catalog.char_length(p_mobile_number)>32 THEN
    RAISE EXCEPTION 'A valid mobile number is required' USING ERRCODE='22023';
  END IF;
  v_digits:=pg_catalog.regexp_replace(p_mobile_number,'[^0-9]','','g');
  IF pg_catalog.char_length(v_digits) NOT BETWEEN 8 AND 15 THEN
    RAISE EXCEPTION 'A valid mobile number is required' USING ERRCODE='22023';
  END IF;
  v_phone:=CASE WHEN pg_catalog.left(pg_catalog.btrim(p_mobile_number),1)='+' THEN '+' ELSE '' END||v_digits;

  SELECT b.* INTO v_order FROM public.billing_orders b
  WHERE b.id=p_billing_order_id AND b.owner_id=v_owner_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment record is unavailable' USING ERRCODE='P0002'; END IF;

  -- Return the canonical record before checking its current state/window.
  SELECT r.* INTO v_request FROM public.billing_refund_requests r
  WHERE r.billing_order_id=p_billing_order_id AND r.owner_id=v_owner_id;
  IF FOUND THEN
    RETURN QUERY SELECT v_request.id,v_request.status,v_request.amount_inr;
    RETURN;
  END IF;
  IF v_order.status<>'paid' THEN
    RAISE EXCEPTION 'Only a completed payment can be submitted for refund review' USING ERRCODE='P0001';
  END IF;

  v_eligible:=v_order.paid_at IS NOT NULL
    AND pg_catalog.now()<=v_order.paid_at+interval '3 days';
  INSERT INTO public.billing_refund_requests(
    billing_order_id,owner_id,amount_inr,reason,mobile_number,refund_window_eligible,refund_window_reason
  ) VALUES (
    p_billing_order_id,v_owner_id,v_order.amount_due_inr,pg_catalog.btrim(p_reason),v_phone,v_eligible,
    CASE WHEN v_eligible
      THEN 'Requested within three days of successful payment confirmation'
      ELSE 'Submitted after the three-day window; owner discretion required'
    END
  ) RETURNING * INTO v_request;
  RETURN QUERY SELECT v_request.id,v_request.status,v_request.amount_inr;
END;
$$;
REVOKE ALL ON FUNCTION public.request_billing_refund(uuid,text,text) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.request_billing_refund(uuid,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.review_billing_refund(
  p_refund_request_id uuid,p_decision text,p_review_note text,p_actor_id uuid
)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_request public.billing_refund_requests%ROWTYPE;
  v_note text:=NULLIF(pg_catalog.btrim(p_review_note),'');
BEGIN
  IF p_refund_request_id IS NULL OR p_actor_id IS NULL
    OR p_decision IS NULL OR p_decision NOT IN('approved','rejected')
    OR pg_catalog.char_length(COALESCE(p_review_note,''))>1000 THEN
    RAISE EXCEPTION 'Invalid refund review decision' USING ERRCODE='22023';
  END IF;
  IF p_decision='rejected' AND (v_note IS NULL OR pg_catalog.char_length(v_note)<10) THEN
    RAISE EXCEPTION 'A rejection reason of at least 10 characters is required' USING ERRCODE='22023';
  END IF;
  SELECT r.* INTO v_request FROM public.billing_refund_requests r
  WHERE r.id=p_refund_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Refund request is unavailable' USING ERRCODE='P0002'; END IF;
  IF v_request.status<>'pending' THEN
    RAISE EXCEPTION 'Refund request has already been reviewed' USING ERRCODE='55000';
  END IF;
  IF p_decision='approved' AND NOT v_request.refund_window_eligible
    AND (v_note IS NULL OR pg_catalog.char_length(v_note)<10) THEN
    RAISE EXCEPTION 'An exception approval reason of at least 10 characters is required' USING ERRCODE='22023';
  END IF;
  UPDATE public.billing_refund_requests SET status=p_decision,review_note=v_note,reviewed_at=pg_catalog.now()
  WHERE id=p_refund_request_id;
  INSERT INTO public.owner_audit_logs(actor_id,action,target_type,target_id,reason,metadata)
  VALUES(
    p_actor_id,'billing_refund.'||p_decision,'billing_refund_request',p_refund_request_id::text,
    CASE WHEN NOT v_request.refund_window_eligible AND p_decision='approved'
      THEN 'Owner approved an exceptional late refund request'
      ELSE 'Owner reviewed customer refund request' END,
    pg_catalog.jsonb_build_object('owner_id',v_request.owner_id,'billing_order_id',v_request.billing_order_id,
      'amount_inr',v_request.amount_inr,'decision',p_decision,'refund_window_eligible',v_request.refund_window_eligible,
      'review_note',v_note)
  );
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.review_billing_refund(uuid,text,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.review_billing_refund(uuid,text,text,uuid) TO service_role;
