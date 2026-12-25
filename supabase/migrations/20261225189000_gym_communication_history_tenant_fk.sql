-- Bind communication history to the complete Gym tenant identity.
-- Deferred NO ACTION preserves history on member deletion while still allowing
-- a site/owner deletion transaction to cascade both the member and its logs.
DO $preflight$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.gym_communication_logs log
    LEFT JOIN public.gym_members member
      ON member.id = log.member_id
     AND member.site_id = log.site_id
     AND member.owner_id = log.owner_id
    WHERE member.id IS NULL
  ) THEN
    RAISE EXCEPTION 'Gym communication history contains a tenant mismatch; repair rows before adding the composite foreign key';
  END IF;
END;
$preflight$;

ALTER TABLE public.gym_communication_logs
  DROP CONSTRAINT IF EXISTS gym_communication_logs_member_id_fkey;

ALTER TABLE public.gym_communication_logs
  ADD CONSTRAINT gym_communication_logs_member_tenant_fkey
  FOREIGN KEY (member_id, site_id, owner_id)
  REFERENCES public.gym_members (id, site_id, owner_id)
  ON DELETE NO ACTION
  DEFERRABLE INITIALLY DEFERRED
  NOT VALID;

ALTER TABLE public.gym_communication_logs
  VALIDATE CONSTRAINT gym_communication_logs_member_tenant_fkey;
