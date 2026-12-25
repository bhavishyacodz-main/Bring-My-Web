import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(new URL("../supabase/migrations/20261225180000_gym_registration_durable_limits_and_communication_guards.sql", import.meta.url), "utf8");
const paymentMigration = readFileSync(new URL("../supabase/migrations/20261225181000_gym_pending_payment_preview_amount_guard.sql", import.meta.url), "utf8");
const ownerRoute = readFileSync(new URL("../src/app/api/gym/[siteId]/route.ts", import.meta.url), "utf8");
const joinRoute = readFileSync(new URL("../src/app/api/gym/[siteId]/join/route.ts", import.meta.url), "utf8");

describe("Gym Area 16 financial and registration integrity", () => {
  it("uses the authoritative publication policy for public registration", () => {
    expect(migration).toContain("public.is_site_publication_entitled(site.id)");
    expect(migration).toContain("NOT public.is_site_deletion_pending(site.id)");
  });

  it("commits rate-limit increments for expected duplicate and throttled outcomes", () => {
    expect(migration).toContain("RETURNS jsonb");
    expect(migration).toContain("'REGISTRATION_LIMIT_REACHED'");
    expect(migration).toContain("'DAILY_REGISTRATION_LIMIT_REACHED'");
    expect(migration).toContain("'ALREADY_REGISTERED'");
    expect(migration).toContain("ON CONFLICT (site_id, whatsapp_number) DO NOTHING");
    expect(migration).not.toMatch(/IF v_attempts > 5 THEN\s+RAISE EXCEPTION/i);
  });

  it("enforces communication consent and reminder eligibility inside PostgreSQL", () => {
    expect(migration).toContain("CREATE TRIGGER gym_communication_log_eligibility");
    expect(migration).toContain("v_member.whatsapp_general_consent IS NOT TRUE");
    expect(migration).toContain("v_member.whatsapp_marketing_consent IS NOT TRUE");
    expect(migration).toContain("payment.status = 'pending'");
  });

  it("requires the previewed pending-payment amount and stores immutable plan terms", () => {
    expect(paymentMigration).toContain("p_expected_amount_inr integer");
    expect(paymentMigration).toContain("v_amount <> p_expected_amount_inr");
    expect(paymentMigration).toContain("plan_name_snapshot, duration_months_snapshot");
    expect(paymentMigration).toContain("pg_catalog.sha256");
    expect(paymentMigration).toContain("DROP FUNCTION IF EXISTS public.gym_record_payment(uuid,uuid,uuid,text,text,date,text,uuid)");
  });

  it("uses the authoritative Gym write gate and validates action names before mutations", () => {
    expect(ownerRoute).toContain('supabase.rpc("gym_owner_write_allowed"');
    expect(ownerRoute).toContain("allowedActions");
    expect(ownerRoute).not.toContain('from("site_publish_entitlements").select("id")');
  });

  it("maps durable registration outcomes to safe HTTP responses", () => {
    expect(joinRoute).toContain("REGISTRATION_LIMIT_REACHED");
    expect(joinRoute).toContain("DAILY_REGISTRATION_LIMIT_REACHED");
    expect(joinRoute).toContain("ALREADY_REGISTERED");
    expect(joinRoute).toContain("outcome.ok");
  });
});
