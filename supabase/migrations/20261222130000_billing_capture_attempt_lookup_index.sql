-- Cover the payment-capture attempt foreign key for reconciliation lookups.
-- The payment_id primary key remains the idempotency key; this index supports
-- attempt-level history and cleanup joins without changing payment semantics.
CREATE INDEX IF NOT EXISTS billing_payment_captures_attempt_idx
  ON public.billing_payment_captures(attempt_id);
