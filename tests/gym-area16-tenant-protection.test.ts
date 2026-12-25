import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync(new URL("../supabase/migrations/20261225182000_gym_tenant_identity_and_history_protection.sql", import.meta.url), "utf8");

describe("Gym tenant and financial-history protection", () => {
  it("prevents member, plan and profile ownership changes", () => {
    expect(sql).toContain("gym_members_identity_immutable");
    expect(sql).toContain("gym_plans_identity_immutable");
    expect(sql).toContain("gym_profiles_identity_immutable");
    expect(sql).toContain("NEW.owner_id IS DISTINCT FROM OLD.owner_id");
    expect(sql).toContain("NEW.site_id IS DISTINCT FROM OLD.site_id");
  });

  it("retains members and plans instead of allowing destructive hard deletes", () => {
    expect(sql).toContain("REVOKE DELETE ON public.gym_members, public.gym_membership_plans FROM authenticated");
    expect(sql).toContain("DROP POLICY IF EXISTS gym_members_owner_delete");
    expect(sql).toContain("DROP POLICY IF EXISTS gym_plans_owner_delete");
  });

  it("checks site and related tenant records in financial read policies", () => {
    expect(sql).toContain("CREATE POLICY gym_payments_owner_read");
    expect(sql).toContain("CREATE POLICY gym_memberships_owner_read");
    expect(sql).toContain("CREATE POLICY gym_reminders_owner_read");
    expect(sql).toContain("site.template_id = 'tpl_gym_membership_manager_v1'");
    expect(sql).toContain("membership.member_id = gym_reminder_logs.member_id");
  });
});
