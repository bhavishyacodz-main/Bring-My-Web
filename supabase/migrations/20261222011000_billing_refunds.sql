-- Full-refund request workflow. Customers can request; only the configured
-- owner service can approve/reject and record a completed manual provider refund.

CREATE TABLE public.billing_refund_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  billing_order_id uuid NOT NULL UNIQUE REFERENCES public.billing_orders(id) ON DELETE RESTRICT,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  amount_inr integer NOT NULL,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  review_note text,
  refund_reference text,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  reviewed_at timestamptz,
  completed_at timestamptz,
  CONSTRAINT billing_refund_amount_check CHECK(amount_inr>0),
  CONSTRAINT billing_refund_reason_check CHECK(pg_catalog.char_length(reason) BETWEEN 10 AND 1000),
  CONSTRAINT billing_refund_status_check CHECK(status IN('pending','approved','rejected','completed')),
  CONSTRAINT billing_refund_reference_check CHECK(
    (status='completed' AND refund_reference IS NOT NULL AND completed_at IS NOT NULL)
    OR status<>'completed'
  )
);
CREATE UNIQUE INDEX billing_refund_reference_unique
  ON public.billing_refund_requests(refund_reference) WHERE refund_reference IS NOT NULL;
CREATE INDEX billing_refund_owner_history_idx
  ON public.billing_refund_requests(owner_id,created_at DESC);
ALTER TABLE public.billing_refund_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_refund_requests FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.billing_refund_requests TO authenticated;
GRANT SELECT,INSERT,UPDATE ON public.billing_refund_requests TO service_role;
CREATE POLICY billing_refund_requests_select_own ON public.billing_refund_requests
  FOR SELECT TO authenticated USING(owner_id=(SELECT auth.uid()));

CREATE OR REPLACE FUNCTION public.request_billing_refund(p_billing_order_id uuid,p_reason text)
RETURNS TABLE(refund_request_id uuid,status text,amount_inr integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE
  v_owner_id uuid:=auth.uid();
  v_order public.billing_orders%ROWTYPE;
  v_request public.billing_refund_requests%ROWTYPE;
BEGIN
  IF v_owner_id IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
  IF p_billing_order_id IS NULL OR p_reason IS NULL
    OR pg_catalog.char_length(pg_catalog.btrim(p_reason)) NOT BETWEEN 10 AND 1000 THEN
    RAISE EXCEPTION 'Provide a refund reason between 10 and 1,000 characters' USING ERRCODE='22023';
  END IF;
  SELECT b.* INTO v_order FROM public.billing_orders b
  WHERE b.id=p_billing_order_id AND b.owner_id=v_owner_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment record is unavailable' USING ERRCODE='P0002'; END IF;
  IF v_order.status<>'paid' THEN
    RAISE EXCEPTION 'Only a completed payment can be submitted for refund review' USING ERRCODE='P0001';
  END IF;
  SELECT r.* INTO v_request FROM public.billing_refund_requests r WHERE r.billing_order_id=p_billing_order_id;
  IF FOUND THEN RETURN QUERY SELECT v_request.id,v_request.status,v_request.amount_inr; RETURN; END IF;
  INSERT INTO public.billing_refund_requests(billing_order_id,owner_id,amount_inr,reason)
  VALUES(p_billing_order_id,v_owner_id,v_order.amount_due_inr,pg_catalog.btrim(p_reason))
  RETURNING * INTO v_request;
  RETURN QUERY SELECT v_request.id,v_request.status,v_request.amount_inr;
END;
$$;
REVOKE ALL ON FUNCTION public.request_billing_refund(uuid,text) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.request_billing_refund(uuid,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.review_billing_refund(p_refund_request_id uuid,p_decision text,p_review_note text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_request public.billing_refund_requests%ROWTYPE;
BEGIN
  IF p_refund_request_id IS NULL OR p_decision IS NULL OR p_decision NOT IN('approved','rejected')
    OR pg_catalog.char_length(COALESCE(p_review_note,''))>1000 THEN
    RAISE EXCEPTION 'Invalid refund review decision' USING ERRCODE='22023';
  END IF;
  SELECT r.* INTO v_request FROM public.billing_refund_requests r WHERE r.id=p_refund_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Refund request is unavailable' USING ERRCODE='P0002'; END IF;
  IF v_request.status<>'pending' THEN RAISE EXCEPTION 'Refund request has already been reviewed' USING ERRCODE='55000'; END IF;
  UPDATE public.billing_refund_requests SET status=p_decision,
    review_note=NULLIF(pg_catalog.btrim(p_review_note),''),reviewed_at=pg_catalog.now()
  WHERE id=p_refund_request_id;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.review_billing_refund(uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.review_billing_refund(uuid,text,text) TO service_role;

CREATE OR REPLACE FUNCTION public.complete_billing_refund(p_refund_request_id uuid,p_refund_reference text,p_amount_paise bigint)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_request public.billing_refund_requests%ROWTYPE; v_order public.billing_orders%ROWTYPE;
BEGIN
  IF p_refund_request_id IS NULL OR p_refund_reference IS NULL
    OR pg_catalog.char_length(p_refund_reference) NOT BETWEEN 4 AND 200
    OR p_amount_paise IS NULL OR p_amount_paise<1 THEN
    RAISE EXCEPTION 'Invalid completed refund details' USING ERRCODE='22023';
  END IF;
  SELECT r.* INTO v_request FROM public.billing_refund_requests r WHERE r.id=p_refund_request_id FOR UPDATE;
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
  SELECT b.* INTO v_order FROM public.billing_orders b WHERE b.id=v_request.billing_order_id FOR UPDATE;
  IF NOT FOUND OR v_order.status<>'paid' THEN
    RAISE EXCEPTION 'The original payment is no longer refundable' USING ERRCODE='P0001';
  END IF;
  UPDATE public.billing_refund_requests SET status='completed',refund_reference=p_refund_reference,completed_at=pg_catalog.now()
  WHERE id=p_refund_request_id;
  UPDATE public.billing_orders SET status='refunded',updated_at=pg_catalog.now() WHERE id=v_order.id;
  DELETE FROM public.site_publish_entitlements
  WHERE payment_reference=v_order.razorpay_payment_id AND owner_id=v_order.owner_id
    AND starts_at>=pg_catalog.now();
  UPDATE public.site_publish_entitlements SET expires_at=pg_catalog.now()
  WHERE payment_reference=v_order.razorpay_payment_id AND owner_id=v_order.owner_id
    AND starts_at<pg_catalog.now();
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.complete_billing_refund(uuid,text,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.complete_billing_refund(uuid,text,bigint) TO service_role;
