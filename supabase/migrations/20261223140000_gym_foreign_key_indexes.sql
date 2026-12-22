-- Add covering indexes for Gym ownership and tenant-scoped foreign keys.
CREATE INDEX IF NOT EXISTS gym_members_owner_id_fk_idx
  ON public.gym_members (owner_id);
CREATE INDEX IF NOT EXISTS gym_membership_plans_owner_id_fk_idx
  ON public.gym_membership_plans (owner_id);
CREATE INDEX IF NOT EXISTS gym_profiles_owner_id_fk_idx
  ON public.gym_profiles (owner_id);
CREATE INDEX IF NOT EXISTS gym_memberships_owner_id_fk_idx
  ON public.gym_memberships (owner_id);
CREATE INDEX IF NOT EXISTS gym_memberships_member_tenant_fk_idx
  ON public.gym_memberships (member_id, site_id, owner_id);
CREATE INDEX IF NOT EXISTS gym_memberships_payment_tenant_fk_idx
  ON public.gym_memberships (payment_id, site_id, owner_id);
CREATE INDEX IF NOT EXISTS gym_memberships_plan_tenant_fk_idx
  ON public.gym_memberships (plan_id, site_id, owner_id);
CREATE INDEX IF NOT EXISTS gym_payments_owner_id_fk_idx
  ON public.gym_payments (owner_id);
CREATE INDEX IF NOT EXISTS gym_payments_member_tenant_fk_idx
  ON public.gym_payments (member_id, site_id, owner_id);
CREATE INDEX IF NOT EXISTS gym_payments_plan_tenant_fk_idx
  ON public.gym_payments (plan_id, site_id, owner_id);
CREATE INDEX IF NOT EXISTS gym_reminder_logs_owner_id_fk_idx
  ON public.gym_reminder_logs (owner_id);
CREATE INDEX IF NOT EXISTS gym_reminder_logs_member_tenant_fk_idx
  ON public.gym_reminder_logs (member_id, site_id, owner_id);
CREATE INDEX IF NOT EXISTS gym_reminder_logs_membership_tenant_fk_idx
  ON public.gym_reminder_logs (membership_id, site_id, owner_id);
