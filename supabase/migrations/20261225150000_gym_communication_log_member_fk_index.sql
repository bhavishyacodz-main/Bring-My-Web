-- Support member-scoped cleanup and joins for Gym communication history.
-- The existing (site_id, owner_id, recorded_at, id) index does not cover
-- the member_id foreign key because member_id is not a leading column.
CREATE INDEX IF NOT EXISTS gym_communication_logs_member_id_fk_idx
  ON public.gym_communication_logs (member_id);
