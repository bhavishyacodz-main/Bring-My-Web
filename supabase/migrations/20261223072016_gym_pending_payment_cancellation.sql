-- Pending manual payment records can be cancelled safely; paid records remain immutable.
ALTER TABLE public.gym_payments ADD COLUMN IF NOT EXISTS cancelled_at timestamptz;
ALTER TABLE public.gym_payments DROP CONSTRAINT IF EXISTS gym_payments_status_check;
ALTER TABLE public.gym_payments DROP CONSTRAINT IF EXISTS gym_payments_check;
ALTER TABLE public.gym_payments ADD CONSTRAINT gym_payments_status_check CHECK (status IN ('paid','pending','cancelled'));
ALTER TABLE public.gym_payments ADD CONSTRAINT gym_payments_paid_cancelled_state_check CHECK (
  (status='paid' AND paid_at IS NOT NULL AND cancelled_at IS NULL)
  OR (status='pending' AND paid_at IS NULL AND cancelled_at IS NULL)
  OR (status='cancelled' AND paid_at IS NULL AND cancelled_at IS NOT NULL)
);
CREATE OR REPLACE FUNCTION public.gym_cancel_pending_payment(p_payment_id uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_payment public.gym_payments%ROWTYPE;
BEGIN
  SELECT * INTO v_payment FROM public.gym_payments WHERE id=p_payment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment not found' USING ERRCODE='P0002'; END IF;
  PERFORM public.gym_assert_owner_access(v_payment.site_id);
  IF v_payment.owner_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Payment not found' USING ERRCODE='P0002'; END IF;
  IF v_payment.status='cancelled' THEN RETURN true; END IF;
  IF v_payment.status<>'pending' THEN
    RAISE EXCEPTION 'A manually confirmed payment cannot be cancelled here. Use the payment correction process.' USING ERRCODE='22023';
  END IF;
  UPDATE public.gym_payments SET status='cancelled',cancelled_at=pg_catalog.now() WHERE id=p_payment_id;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.gym_cancel_pending_payment(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.gym_cancel_pending_payment(uuid) TO authenticated;
