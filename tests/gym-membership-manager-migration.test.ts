import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const schemaSql = readFileSync(new URL("../supabase/migrations/20261222203529_gym_membership_manager.sql", import.meta.url), "utf8");
const pricingSql = readFileSync(new URL("../supabase/migrations/20261222203626_gym_template_registry_and_pricing.sql", import.meta.url), "utf8");
const enquirySql = readFileSync(new URL("../supabase/migrations/20261222210253_gym_public_enquiries.sql", import.meta.url), "utf8");
const deletionGuardSql = readFileSync(new URL("../supabase/migrations/20261223141620_gym_write_guard_site_deletion.sql", import.meta.url), "utf8");
const reminderReconciliationSql = readFileSync(new URL("../supabase/migrations/20261223151756_reconcile_gym_reminder_rpc.sql", import.meta.url), "utf8");
const trialAndIdentitySql = readFileSync(new URL("../supabase/migrations/20261223141634_per_template_free_trials_and_site_identity.sql", import.meta.url), "utf8");
const gymTemplateVersionSql = readFileSync(new URL("../supabase/migrations/20261225141000_gym_template_schema_1_0_2.sql", import.meta.url), "utf8");
const communicationLogIndexSql = readFileSync(new URL("../supabase/migrations/20261225150000_gym_communication_log_member_fk_index.sql", import.meta.url), "utf8");

describe("Gym Membership Manager database contract", () => {
  it("keeps the first-release data model limited to gym operations", () => {
    for (const table of ["gym_profiles", "gym_membership_plans", "gym_members", "gym_payments", "gym_memberships", "gym_reminder_logs"]) {
      expect(schemaSql).toContain("CREATE TABLE public." + table);
      expect(schemaSql).toContain("ALTER TABLE public." + table + " ENABLE ROW LEVEL SECURITY");
    }
    expect(schemaSql).not.toMatch(/CREATE TABLE public\.gym_(attendance|trainers|workouts|diets|payroll)/i);
  });

  it("requires an active site entitlement for owner mutations and payment activation", () => {
    expect(schemaSql).toContain("e.starts_at <= pg_catalog.now() AND e.expires_at > pg_catalog.now()");
    expect(schemaSql).toContain("s.id = gym_profiles.site_id");
    expect(schemaSql).toContain("s.id = gym_membership_plans.site_id");
    expect(schemaSql).toContain("s.id = gym_members.site_id");
    expect(schemaSql).toContain("REVOKE ALL ON FUNCTION public.gym_apply_paid_payment(uuid,date) FROM PUBLIC, anon, authenticated, service_role");
    expect(schemaSql).toContain("Payment must be confirmed before activation");
    expect(schemaSql).toContain("FUNCTION public.gym_dashboard_summary(p_site_id uuid)");
    expect(schemaSql).toContain("GRANT EXECUTE ON FUNCTION public.gym_dashboard_summary(uuid) TO authenticated");
    expect(schemaSql).toContain("FOR UPDATE;");
    expect(schemaSql).toContain("GRANT EXECUTE ON FUNCTION public.gym_confirm_payment(uuid,date) TO authenticated");
  });

  it("records explicit WhatsApp consent and prevents reminders after opt-out", () => {
    expect(schemaSql).toContain("whatsapp_consent_at");
    expect(schemaSql).toContain("NOT v_member.whatsapp_consent");
    expect(schemaSql).toContain("gym_public_register_member");
    expect(schemaSql).toContain("CASE WHEN p_whatsapp_consent THEN pg_catalog.now() ELSE NULL END");
  });

  it("uses Indian calendar dates and preserves pending payment start dates", () => {
    expect(schemaSql).toContain("AT TIME ZONE 'Asia/Kolkata'");
    expect(schemaSql).toContain("requested_starts_on");
    expect(schemaSql).toContain("duration_months BETWEEN 1 AND 36");
    expect(schemaSql).toContain("UNIQUE (membership_id, reminder_type)");
    expect(schemaSql).toContain("v_payment.requested_starts_on");
  });

  it("allows secure public Gym Manager enquiries through the existing owner inbox", () => {
    expect(enquirySql).toContain("'tpl_gym_membership_manager_v1'");
    expect(enquirySql).toContain("public.is_site_publication_entitled(s.id)");
    expect(enquirySql).toContain("NOT public.is_site_deletion_pending(s.id)");
    expect(enquirySql).toContain("INSERT INTO public.site_enquiries");
    expect(enquirySql).toContain("v_email = '' AND v_phone = ''");
    expect(enquirySql).toContain("interval '1 hour'");
    expect(enquirySql).toContain("GRANT EXECUTE ON FUNCTION public.submit_public_site_enquiry");
  });

  it("uses the approved separate Gym Manager access prices", () => {
    expect(pricingSql).toContain("'tpl_gym_membership_manager_v1',30,299");
    expect(pricingSql).toContain("'tpl_gym_membership_manager_v1',90,499");
    expect(pricingSql).toContain("'tpl_gym_membership_manager_v1',180,749");
    expect(schemaSql).toContain("public.site_publish_entitlements");
  });

  it("previews and atomically confirms server-calculated membership dates", () => {
    expect(trialAndIdentitySql).toContain("FUNCTION public.gym_preview_payment_period(");
    expect(trialAndIdentitySql).toContain("AT TIME ZONE 'Asia/Kolkata'");
    expect(trialAndIdentitySql).toContain("FUNCTION public.gym_record_payment_with_period(");
    expect(trialAndIdentitySql).toContain("p_expected_starts_on");
    expect(trialAndIdentitySql).toContain("p_expected_expires_on");
    expect(trialAndIdentitySql).toContain("Membership dates changed. Review the updated server-calculated period");
    expect(trialAndIdentitySql).toContain("FUNCTION public.gym_confirm_payment_with_period(");
    expect(trialAndIdentitySql).toContain("FOR UPDATE");
  });

  it("requires versioned readiness for trial, identity, media and Gym contracts", () => {
    expect(trialAndIdentitySql).toContain("FUNCTION public.billing_commercial_schema_status_v2()");
    expect(trialAndIdentitySql).toContain("site_template_trial_redemptions");
    expect(trialAndIdentitySql).toContain("site_template_first_publications");
    expect(trialAndIdentitySql).toContain("sites_one_per_template");
    expect(trialAndIdentitySql).toContain("private.is_public_site_media_object(text,text)");
    expect(trialAndIdentitySql).toContain("public.gym_preview_payment_period(uuid,uuid,uuid,date)");
  });

  it("upgrades Gym drafts to the immutable 1.0.2 schema without rewriting publication history", () => {
    expect(gymTemplateVersionSql).toContain("INSERT INTO public.site_template_schema_registry");
    expect(gymTemplateVersionSql).toContain("'1.0.2'");
    expect(gymTemplateVersionSql).toContain("UPDATE public.site_template_registry");
    expect(gymTemplateVersionSql).toContain("UPDATE public.sites");
    expect(gymTemplateVersionSql).toContain("template_version = '1.0.2'");
    expect(gymTemplateVersionSql).not.toContain("UPDATE public.site_publications");
  });

  it("reconciles reminder validation, active-membership selection and resend timestamps", () => {
    expect(reminderReconciliationSql).toContain("p_reminder_type IS NULL");
    expect(reminderReconciliationSql).toContain("CASE WHEN expires_on >= v_today THEN 0 ELSE 1 END");
    expect(reminderReconciliationSql).toContain("DO UPDATE SET recorded_at = EXCLUDED.recorded_at");
    expect(reminderReconciliationSql).toContain("SET search_path = ''");
  });

  it("makes Gym workspaces read-only while website deletion is pending", () => {
    expect(deletionGuardSql).toContain("public.is_site_deletion_pending(s.id)");
    expect(deletionGuardSql).toContain("public.gym_owner_write_allowed(p_site_id)");
    expect(deletionGuardSql).toContain("CREATE POLICY gym_members_owner_update");
    expect(deletionGuardSql).toContain("CREATE POLICY gym_plans_owner_insert");
    expect(deletionGuardSql).toContain("CREATE POLICY gym_profiles_owner_delete");
    expect(deletionGuardSql).toContain("GRANT EXECUTE ON FUNCTION public.gym_owner_write_allowed(uuid) TO authenticated");
  });

  it("indexes the Gym communication log member foreign key", () => {
    expect(communicationLogIndexSql).toContain("CREATE INDEX IF NOT EXISTS gym_communication_logs_member_id_fk_idx");
    expect(communicationLogIndexSql).toContain("ON public.gym_communication_logs (member_id)");
  });

});