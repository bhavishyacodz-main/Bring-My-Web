-- Bound reconciliation retries so non-paying provider orders cannot monopolise
-- every scheduled batch and starve newer payment attempts.
ALTER TABLE public.billing_payment_attempts
  ADD COLUMN IF NOT EXISTS last_reconciled_at timestamptz;

CREATE INDEX IF NOT EXISTS billing_payment_attempts_reconciliation_idx
  ON public.billing_payment_attempts(last_reconciled_at, created_at)
  WHERE provider_status IN ('unknown','created','attempted','failed','expired','paid','duplicate_capture');

COMMENT ON COLUMN public.billing_payment_attempts.last_reconciled_at IS
  'Last successful provider-state inspection by the scheduled payment reconciler; failed inspections remain eligible immediately.';
