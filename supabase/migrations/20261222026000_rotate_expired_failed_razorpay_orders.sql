-- Safely rotate an expired Razorpay order only after the trusted server has
-- verified that every recorded attempt is final-failed (or no attempt was made).
-- Razorpay requires a new Order ID for each retry after a failed payment attempt.
CREATE OR REPLACE FUNCTION public.replace_failed_razorpay_billing_order(
  p_order_id uuid,
  p_expected_razorpay_order_id text,
  p_provider_order_status text,
  p_provider_attempts integer,
  p_all_attempts_failed boolean
)
RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $replace$
DECLARE v_expires_at timestamptz;
BEGIN
  IF p_order_id IS NULL
    OR p_expected_razorpay_order_id IS NULL
    OR p_expected_razorpay_order_id !~ '^order_[A-Za-z0-9]{8,40}$'
    OR p_provider_order_status IS NULL OR p_provider_order_status NOT IN ('created','attempted')
    OR p_provider_attempts IS NULL OR p_provider_attempts < 0
    OR p_all_attempts_failed IS DISTINCT FROM true
    OR (p_provider_order_status='created' AND p_provider_attempts<>0)
    OR (p_provider_order_status='attempted' AND p_provider_attempts=0) THEN
    RAISE EXCEPTION 'Provider checkout is not confirmed safe to replace' USING ERRCODE='22023';
  END IF;

  UPDATE public.billing_orders
  SET razorpay_order_id=NULL,
      expires_at=pg_catalog.now()+interval '20 minutes',
      checkout_claimed_until=NULL,
      updated_at=pg_catalog.now()
  WHERE id=p_order_id
    AND status='pending'
    AND expires_at<=pg_catalog.now()
    AND razorpay_order_id=p_expected_razorpay_order_id
  RETURNING expires_at INTO v_expires_at;

  RETURN v_expires_at;
END;
$replace$;
REVOKE ALL ON FUNCTION public.replace_failed_razorpay_billing_order(uuid,text,text,integer,boolean)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.replace_failed_razorpay_billing_order(uuid,text,text,integer,boolean)
  TO service_role;
