-- Allow trusted server reconciliation to release an expired provider order only
-- after Razorpay confirms the order expired and no captured payment exists.
CREATE OR REPLACE FUNCTION public.expire_unpaid_billing_order(
  p_order_id uuid,
  p_provider_order_status text,
  p_no_captured_payment boolean
)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_offer_id uuid;
BEGIN
  IF p_order_id IS NULL OR p_provider_order_status IS DISTINCT FROM 'expired'
    OR p_no_captured_payment IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Provider expiry was not confirmed' USING ERRCODE='22023';
  END IF;
  UPDATE public.billing_orders
  SET status='cancelled',failure_code='PROVIDER_ORDER_EXPIRED_NO_CAPTURE',
      checkout_claimed_until=NULL,updated_at=pg_catalog.now()
  WHERE id=p_order_id AND status='pending'
    AND razorpay_order_id IS NOT NULL AND expires_at<=pg_catalog.now()
  RETURNING offer_id INTO v_offer_id;
  IF NOT FOUND THEN RETURN false; END IF;
  IF v_offer_id IS NOT NULL THEN
    UPDATE public.customer_plan_offers
    SET reserved_count=GREATEST(0,reserved_count-1)
    WHERE id=v_offer_id;
  END IF;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.expire_unpaid_billing_order(uuid,text,boolean)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.expire_unpaid_billing_order(uuid,text,boolean)
  TO service_role;
