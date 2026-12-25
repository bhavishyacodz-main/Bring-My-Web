import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(new URL("../supabase/migrations/20261225180000_gym_registration_durable_limits_and_communication_guards.sql", import.meta.url), "utf8");
const paymentMigration = readFileSync(new URL("../supabase/migrations/20261225181000_gym_pending_payment_preview_amount_guard.sql", import.meta.url), "utf8");
const ownerRoute = readFileSync(new URL("../src/app/api/gym/[siteId]/route.ts", import.meta.url), "utf8");
const joinRoute = readFileSync(new URL("../src/app/api/gym/[siteId]/join/route.ts", import.meta.url), "utf8");
const tenantMigration = readFileSync(new URL("../supabase/migrations/20261225182000_gym_tenant_identity_and_history_protection.sql", import.meta.url), "utf8");
const publicMigration = readFileSync(new URL("../supabase/migrations/20261225183000_gym_public_complimentary_access_alignment.sql", import.meta.url), "utf8");
const workspace = readFileSync(new URL("../src/features/gym/gym-workspace.tsx", import.meta.url), "utf8");
const consentMigration = readFileSync(new URL("../supabase/migrations/20261225184000_gym_atomic_member_consent_update.sql", import.meta.url), "utf8");
const phoneLibrary = readFileSync(new URL("../src/lib/phone.ts", import.meta.url), "utf8");
const paymentSearchMigration = readFileSync(new URL("../supabase/migrations/20261225185000_gym_payment_search_ids.sql", import.meta.url), "utf8");
const publicRegistrationMigration = readFileSync(new URL("../supabase/migrations/20261225190000_gym_public_optional_registration_fields.sql", import.meta.url), "utf8");
const ownerAccessMigration = readFileSync(new URL("../supabase/migrations/20261225191000_gym_owner_write_access_source_parity.sql", import.meta.url), "utf8");

describe("Gym Area 16 financial and registration integrity", () => {

  it("uses one canonical phone normalizer across Gym APIs and WhatsApp links", () => {
    expect(phoneLibrary).toContain("export function normalizePhoneNumber");
    expect(ownerRoute).toContain('import { normalizePhoneNumber } from "@/lib/phone"');
    expect(joinRoute).toContain('import { normalizePhoneNumber } from "@/lib/phone"');
    expect(phoneLibrary).toContain('digits.startsWith("0")');
    expect(phoneLibrary).toContain('digits.startsWith("910")');
  });

  it("uses the authoritative publication policy for public registration", () => {
    expect(migration).toContain("public.site_publish_account_overrides");
    expect(migration).toContain("account_override.expires_at IS NULL OR account_override.expires_at > pg_catalog.now()");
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
    expect(migration).toContain("'membership_offer', 'custom'");
    expect(ownerRoute).toContain('["membership_offer","custom"].includes(String(body.messageType))');
    expect(workspace).toContain('["membership_offer","custom"].includes(selectedType)');
    expect(migration).toContain("payment.status = 'pending'");
  });

  it("requires the previewed pending-payment amount and stores immutable plan terms", () => {
    expect(paymentMigration).toContain("p_expected_amount_inr integer");
    expect(paymentMigration).toContain("p_expected_starts_on date");
    expect(paymentMigration).toContain("p_expected_expires_on date");
    expect(paymentMigration).toContain("p_expected_duration_months integer");
    expect(paymentMigration).toContain("v_amount <> p_expected_amount_inr");
    expect(paymentMigration).toContain("v_months <> p_expected_duration_months");
    expect(paymentMigration).toContain("v_start <> p_expected_starts_on");
    expect(paymentMigration).toContain("A pending payment already exists for this member and plan");
    expect(paymentMigration).toContain("v_existing_fingerprint IS DISTINCT FROM v_legacy_fingerprint");
    expect(paymentMigration).toContain("plan_name_snapshot, duration_months_snapshot");
    expect(paymentMigration).toContain("pg_catalog.sha256");
    expect(paymentMigration).toContain("DROP FUNCTION IF EXISTS public.gym_record_payment(uuid,uuid,uuid,text,text,date,text,uuid)");
  });

  it("uses the authoritative Gym write gate and validates action names before mutations", () => {
    expect(ownerRoute).toContain('supabase.rpc("gym_owner_write_allowed"');
    expect(ownerRoute).toContain("allowedActions");
    expect(ownerRoute).toContain('const email=typeof body.email==="string"');
    expect(ownerRoute).not.toContain('from("site_publish_entitlements").select("id")');
  });


  it("binds pending payments to the exact previewed amount, dates and duration", () => {
    expect(ownerRoute).toContain("p_expected_starts_on:body.expectedStartsOn");
    expect(ownerRoute).toContain("p_expected_expires_on:body.expectedExpiresOn");
    expect(ownerRoute).toContain("p_expected_duration_months:body.expectedDurationMonths");
    expect(workspace).toContain("expectedDurationMonths: currentPaymentPreview?.duration_months");
  });

  it("protects profile counters and tenant-scoped public plan reads", () => {
    expect(tenantMigration).toContain("REVOKE INSERT, UPDATE, DELETE ON public.gym_profiles FROM authenticated");
    expect(tenantMigration).toContain("DROP POLICY IF EXISTS gym_profiles_owner_update");
    expect(publicMigration).toContain("site.user_id = plan.owner_id");
  });






  it("defines the authoritative paid-or-complimentary Gym owner write gate in migrations", () => {
    expect(ownerAccessMigration).toContain("public.gym_owner_write_allowed");
    expect(ownerAccessMigration).toContain("public.site_publish_entitlements");
    expect(ownerAccessMigration).toContain("public.site_publish_account_overrides");
    expect(ownerAccessMigration).toContain("public.is_site_deletion_pending");
    expect(ownerAccessMigration).toContain("GRANT EXECUTE ON FUNCTION public.gym_owner_write_allowed(uuid) TO authenticated");
  });

  it("keeps public registration optional-contact and complimentary-access rules", () => {
    expect(publicRegistrationMigration).toContain("v_email <> ''");
    expect(publicRegistrationMigration).toContain("v_location <> ''");
    expect(publicRegistrationMigration).toContain("public.site_publish_account_overrides");
    expect(publicRegistrationMigration).toContain("'ALREADY_REGISTERED'");
    expect(publicRegistrationMigration).toContain("'DAILY_REGISTRATION_LIMIT_REACHED'");
  });

  it("recovers identical member-create retries without creating a second member", () => {
    expect(ownerRoute).toContain("const recovered=await supabase.from(\"gym_members\")");
    expect(ownerRoute).toContain("if(recovered.data) return json({ok:true,recovered:true");
    expect(ownerRoute).toContain("different member details");
  });

  it("preserves underscores in member email searches and exposes inactive plans explicitly", () => {
    expect(ownerRoute).toContain("@._+ -");
    expect(ownerRoute).toContain('url.searchParams.get("includeInactive")');
    expect(ownerRoute).toContain('includeInactive!=="true"');
  });

  it("searches payment history by member, plan, note and reference within the owner site", () => {
    expect(paymentSearchMigration).toContain("public.gym_payment_search_ids");
    expect(paymentSearchMigration).toContain("payment.owner_id = v_owner");
    expect(paymentSearchMigration).toContain("member.name");
    expect(paymentSearchMigration).toContain("plan.name");
    expect(paymentSearchMigration).toContain("payment.id::text");
    expect(paymentSearchMigration).toContain("payment.amount_inr::text");
    expect(paymentSearchMigration).toContain("payment.payment_method");
    expect(paymentSearchMigration).toContain("gym_payment_filtered_summary_readonly");
    expect(paymentSearchMigration).toContain("paid_total_inr bigint");
    expect(paymentSearchMigration).toContain("pending_total_inr bigint");
    expect(paymentSearchMigration).toContain("cancelled_total_inr bigint");
    expect(ownerRoute).toContain('supabase.rpc("gym_payment_search_ids"');
    expect(ownerRoute).toContain('supabase.rpc("gym_payment_filtered_summary_readonly"');
    expect(ownerRoute).toContain("financialTotals:{paidInr");
    expect(ownerRoute).toContain("query=query.in(\"id\",matchedIds as string[])");
  });

  it("serializes member edits and consent timestamp preservation in PostgreSQL", () => {
    expect(consentMigration).toContain("FOR UPDATE");
    expect(consentMigration).toContain("v_member.whatsapp_general_consent_at");
    expect(consentMigration).toContain("A changed WhatsApp number requires fresh consent");
    expect(consentMigration).toContain("REVOKE UPDATE ON public.gym_members FROM authenticated");
    expect(ownerRoute).toContain('supabase.rpc("gym_update_member"');
    expect(ownerRoute).not.toContain('from("gym_members").update(values)');
  });

  it("maps durable registration outcomes to safe HTTP responses", () => {
    expect(joinRoute).toContain("REGISTRATION_LIMIT_REACHED");
    expect(joinRoute).toContain("DAILY_REGISTRATION_LIMIT_REACHED");
    expect(joinRoute).toContain("ALREADY_REGISTERED");
    expect(joinRoute).toContain("outcome.ok");
  });
});
