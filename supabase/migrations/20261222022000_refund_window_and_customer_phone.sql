-- Enforce the first-launch three-day full-refund request window and retain a
-- customer contact number with each request. Owner approval remains separate.
ALTER TABLE public.billing_refund_requests
  ADD COLUMN mobile_number text,
  ADD COLUMN refund_window_eligible boolean NOT NULL DEFAULT false,
  ADD COLUMN refund_window_reason text;

CREATE OR REPLACE FUNCTION public.request_billing_refund(
  p_billing_order_id uuid,
  p_reason text,
  p_mobile_number text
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
  IF v_order.status<>'paid' THEN
    RAISE EXCEPTION 'Only a completed payment can be submitted for refund review' USING ERRCODE='P0001';
  END IF;
  IF v_order.paid_at IS NULL OR pg_catalog.now()>v_order.paid_at+interval '3 days' THEN
    RAISE EXCEPTION 'The three-day full-refund request window has expired' USING ERRCODE='P0001';
  END IF;
  SELECT r.* INTO v_request FROM public.billing_refund_requests r WHERE r.billing_order_id=p_billing_order_id;
  IF FOUND THEN RETURN QUERY SELECT v_request.id,v_request.status,v_request.amount_inr; RETURN; END IF;
  INSERT INTO public.billing_refund_requests(
    billing_order_id,owner_id,amount_inr,reason,mobile_number,refund_window_eligible,refund_window_reason
  ) VALUES (
    p_billing_order_id,v_owner_id,v_order.amount_due_inr,pg_catalog.btrim(p_reason),v_phone,true,
    'Requested within three days of successful payment confirmation'
  ) RETURNING * INTO v_request;
  RETURN QUERY SELECT v_request.id,v_request.status,v_request.amount_inr;
END;
$$;
REVOKE ALL ON FUNCTION public.request_billing_refund(uuid,text) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.request_billing_refund(uuid,text,text) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.request_billing_refund(uuid,text,text) TO authenticated;
