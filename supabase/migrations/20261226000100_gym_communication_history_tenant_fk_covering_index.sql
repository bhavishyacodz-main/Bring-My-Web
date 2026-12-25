-- Cover the composite Gym communication-history tenant foreign key.
-- Keep the member-leading index for member-only lookups; this index supports
-- FK checks across the complete tenant identity tuple.
CREATE INDEX IF NOT EXISTS gym_communication_logs_member_tenant_fk_idx
  ON public.gym_communication_logs (member_id, site_id, owner_id);
