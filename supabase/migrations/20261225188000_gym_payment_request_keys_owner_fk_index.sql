-- Cover the owner foreign key used by Gym payment request-key idempotency cleanup.
-- The primary/unique request-key index does not lead with owner_id.
CREATE INDEX IF NOT EXISTS gym_payment_request_keys_owner_id_fk_idx
  ON public.gym_payment_request_keys (owner_id);
