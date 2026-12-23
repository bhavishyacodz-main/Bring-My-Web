import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const template = readFileSync(new URL("../src/features/templates/packages/gym-membership-manager/v1/Template.jsx", import.meta.url), "utf8");
const publicPage = readFileSync(new URL("../src/app/s/[siteId]/page.tsx", import.meta.url), "utf8");
const publicSite = readFileSync(new URL("../src/server/sites/public-site.ts", import.meta.url), "utf8");
const renderer = readFileSync(new URL("../src/features/templates/published-template-renderer.tsx", import.meta.url), "utf8");
const previewRenderer = readFileSync(new URL("../src/features/templates/template-renderers.tsx", import.meta.url), "utf8");
const editorWorkspace = readFileSync(new URL("../src/features/templates/original-editor-workspace.tsx", import.meta.url), "utf8");
const api = readFileSync(new URL("../src/app/api/gym/[siteId]/route.ts", import.meta.url), "utf8");
const joinApi = readFileSync(new URL("../src/app/api/gym/[siteId]/join/route.ts", import.meta.url), "utf8");
const joinForm = readFileSync(new URL("../src/features/gym/gym-join-form.tsx", import.meta.url), "utf8");
const reminderResendMigration = readFileSync(new URL("../supabase/migrations/20261223240000_gym_reminder_resend_timestamp.sql", import.meta.url), "utf8");
const integrityMigration = readFileSync(new URL("../supabase/migrations/20261223071057_gym_integrity_and_registration.sql", import.meta.url), "utf8");
const registrySyncMigration = readFileSync(new URL("../supabase/migrations/20261223071307_sync_gym_registry_defaults.sql", import.meta.url), "utf8");
const packageRegistry = readFileSync(new URL("../src/features/templates/template-registry.ts", import.meta.url), "utf8");
const packageSchema = readFileSync(new URL("../src/features/templates/packages/gym-membership-manager/v1/source-schema.json", import.meta.url), "utf8");
const easyEditor = readFileSync(new URL("../src/site-studio/editor/EasyEditingTemplateEditor.jsx", import.meta.url), "utf8");
const guidedStudio = readFileSync(new URL("../src/site-studio/editor/guided-studio.js", import.meta.url), "utf8");
const flowContent = readFileSync(new URL("../src/site-studio/editor/flow-content.js", import.meta.url), "utf8");
const rateLimitMigration = readFileSync(new URL("../supabase/migrations/20261223071523_gym_registration_rate_limit.sql", import.meta.url), "utf8");
const readOnlyMigration = readFileSync(new URL("../supabase/migrations/20261223071623_gym_read_only_expired_access.sql", import.meta.url), "utf8");
const reminderMigration = readFileSync(new URL("../supabase/migrations/20261223071810_gym_reminder_membership_selection.sql", import.meta.url), "utf8");
const cancellationMigration = readFileSync(new URL("../supabase/migrations/20261223072016_gym_pending_payment_cancellation.sql", import.meta.url), "utf8");
const summaryMigration = readFileSync(new URL("../supabase/migrations/20261223072719_gym_readonly_dashboard_summary.sql", import.meta.url), "utf8");
const reminderResendMigration = readFileSync(new URL("../supabase/migrations/20261223072759_gym_reminder_resend_marker.sql", import.meta.url), "utf8");
const phoneMigration = readFileSync(new URL("../supabase/migrations/20261223072625_normalize_existing_gym_phone_numbers.sql", import.meta.url), "utf8");
const removeUnsafeRegistrationOverloadMigration = readFileSync(new URL("../supabase/migrations/20261223073023_remove_unsafe_gym_registration_overload.sql", import.meta.url), "utf8");
const privateRateSecretMigration = readFileSync(new URL("../supabase/migrations/20261223074608_gym_private_registration_rate_secret.sql", import.meta.url), "utf8");
const inAppEnquiriesMigration = readFileSync(new URL("../supabase/migrations/20261223072344_gym_in_app_enquiries.sql", import.meta.url), "utf8");
const billingWorkspace = readFileSync(new URL("../src/features/billing/billing-workspace.tsx", import.meta.url), "utf8");
const gymPage = readFileSync(new URL("../src/app/dashboard/sites/[siteId]/gym/page.tsx", import.meta.url), "utf8");
const gymWorkspace = readFileSync(new URL("../src/features/gym/gym-workspace.tsx", import.meta.url), "utf8");
const workspace = readFileSync(new URL("../src/features/gym/gym-workspace.tsx", import.meta.url), "utf8");

describe("Gym Membership Manager integration contract", () => {
  it("includes Gym in the shared guided editor and palette system", () => {
    expect(easyEditor).toContain('manifest.packageId === "tpl_gym_membership_manager_v1"');
    expect(easyEditor).toContain("const flowEnabled =");
    expect(guidedStudio).toContain('id:"forge"');
    expect(guidedStudio).toContain('"gym.palette"');
    expect(flowContent).toContain('"tpl_gym_membership_manager_v1"');
    expect(flowContent).toContain('gym?"Gym name"');
    expect(template).toContain('themeTokens["gym.accent"]');
  });

  it("keeps schema-compatible Gym 1.0.0 publications renderable after the 1.0.1 package update", () => {
    expect(publicSite).toContain('row.template_version === "1.0.0"');
    expect(publicSite).toContain('template?.manifest.version === "1.0.1"');
    expect(publicSite).toContain('contentSchemaVersion === 2');
  });

  it("uses SQL-safe digit extraction for Gym profile and public registration phone numbers", () => {
    const repair = readFileSync(new URL("../supabase/migrations/20261223080000_fix_gym_phone_normalization.sql", import.meta.url), "utf8");
    expect(repair).toContain("regexp_replace(p_whatsapp_number, '[^0-9]', '', 'g')");
    expect(repair).toContain("regexp_replace(p_whatsapp, '[^0-9]', '', 'g')");
    expect(repair).toContain("v_phone !~ '^[+][1-9][0-9]{7,14}$'");
    expect(api).toContain(String.raw`/^[^\s@]+@[^\s@]+\.[^\s@]+$/`);
    expect(workspace).toContain("profile&&joinUrl");
    expect(workspace).toContain("Save your gym details in Settings to activate the member registration QR.");
  });

  it("allows Gym profile email to be blank while requiring a usable location", () => {
    expect(api).toContain('Email is optional.');
    expect(api).toContain('p_email:typeof body.email==="string"?body.email.trim().toLowerCase():""');
    expect(workspace).toContain('Email (optional)');
    expect(workspace).toContain('Location (required)');
  });

  it("renders the saved logo, CTA destinations and CTA visibility", () => {
    expect(template).toContain("header.logoAssetId");
    expect(template).toContain("header.showCta!==false");
    expect(template).toContain("hero.primaryCtaHref");
    expect(template).toContain("hero.secondaryCtaHref");
    expect(template).toContain("actionHref");
    expect(template).toContain("sign\\s*up");
  });

  it("keeps Gym preview membership plans identical to the active public plan catalogue", () => {
    expect(api).toContain('plans:"gym_membership_plans"');
    expect(api).toContain('collection==="plans") query=query.eq("is_active",true)');
    expect(editorWorkspace).toContain('?collection=plans&offset=');
    expect(editorWorkspace).toContain('setTimeout(() => controller.abort(), 20000)');
    expect(editorWorkspace).toContain('window.addEventListener("pageshow", refreshPlans)');
    expect(editorWorkspace).toContain('membershipPlans={membershipPlans}');
    expect(editorWorkspace).toContain('initialAssetUrls={assetUrls} membershipPlans={membershipPlans}');
    expect(previewRenderer).toContain('membershipPlans={membershipPlans}');
    expect(easyEditor).toContain('definition.type === "products" && field.path === "props.items"');
    expect(easyEditor).toContain('window.location.assign(gymManagerHref)');
    expect(editorWorkspace).toContain('gymManagerHref={"/dashboard/sites/"');
    expect(template).toContain('membershipPlansStatus==="loading"');
  });

  it("does not use external stock photos as a public fallback", () => {
    expect(template).not.toContain("images.unsplash.com");
    expect(template).toContain("gym-public-image-placeholder");
  });

  it("uses live database membership plans and never falls back to draft sample prices publicly", () => {
    expect(publicPage).toContain("membershipPlans: Array");
    expect(publicPage).toContain("}> = [];");
    expect(renderer).toContain("membershipPlans = []");
    expect(renderer).toContain("membershipPlans={membershipPlans}");
    expect(template).toContain("Array.isArray(membershipPlans)");
    expect(publicPage).toContain("membershipPlansStatus={membershipPlansStatus}");
    expect(template).toContain("Membership plans are temporarily unavailable");
    expect(template).toContain("No active membership plans are available");
  });

  it("renders editable testimonials, contact channels, opening hours and social links", () => {
    expect(template).toContain('s.type==="testimonials"');
    expect(template).toContain("contact.businessHours");
    expect(template).toContain("contact.whatsapp");
    expect(template).toContain("footer.socialLinks");
    expect(template).toContain("contact.website");
  });

  it("uses an idempotent payment RPC and serializes renewal dates per member", () => {
    expect(api).toContain("p_idempotency_key:body.idempotencyKey");
    expect(api).toContain("export async function GET");
    expect(api).toContain("hasMore:offset+items.length");
    expect(gymWorkspace).toContain("Search all members");
    expect(gymWorkspace).toContain("Load more payments");
    expect(gymWorkspace).toContain("Share link");
    expect(gymWorkspace).toContain("Download QR");
    expect(integrityMigration).toContain("pg_advisory_xact_lock");
    expect(integrityMigration).toContain("FOR UPDATE");
    expect(integrityMigration).toContain("request_fingerprint");
    expect(integrityMigration).toContain("daterange");
  });

  it("requires a published, entitled, non-deletion-pending gym for public registration", () => {
    expect(integrityMigration).toContain("publication.publication_version = s.published_version");
    expect(integrityMigration).toContain("NOT public.is_site_deletion_pending(s.id)");
    expect(integrityMigration).toContain("WhatsApp reminders are optional");
  });

  it("rate-limits public registration by normalized phone", () => {
    expect(rateLimitMigration).toContain("rate_key_hash");
    expect(rateLimitMigration).toContain("attempt_count");
    expect(joinApi).toContain("normalizePhone");
    expect(joinApi).not.toContain("p_rate_key_hash");
    expect(privateRateSecretMigration).toContain("private.gym_registration_rate_secret");
    expect(privateRateSecretMigration).toContain("pg_catalog.sha256");
    expect(removeUnsafeRegistrationOverloadMigration).toContain("DROP FUNCTION IF EXISTS public.gym_public_register_member");
  });

  it("classifies Gym prospects as in-app enquiries in checkout and the catalogue", () => {
    expect(inAppEnquiriesMigration).toContain("enquiries_mode='in-app'");
    expect(billingWorkspace).toContain("In-app enquiry form · rate-limited");
  });

  it("does not send expiry reminders for future renewals", () => {
    expect(reminderMigration).toContain("starts_on<=v_today");
    expect(reminderMigration).toContain("A future renewal is already scheduled");
  });

  it("supports cancellation of pending manual payments without cancelling paid records", () => {
    expect(cancellationMigration).toContain("status IN ('paid','pending','cancelled')");
    expect(cancellationMigration).toContain("gym_cancel_pending_payment");
    expect(cancellationMigration).toContain("v_payment.status<>'pending'");
    expect(api).toContain("gym_cancel_pending_payment");
  });

  it("keeps expired gym owners read-only while preserving their records", () => {
    expect(readOnlyMigration).toContain("gym_members_owner_select");
    expect(readOnlyMigration).toContain("gym_plans_owner_select");
    expect(gymPage).toContain("readOnly={!hasAccess}");
    expect(gymWorkspace).toContain("if (readOnly)");
    expect(gymWorkspace).toContain("Read-only access");
    expect(summaryMigration).toContain("gym_dashboard_summary_readonly");
  });

  it("creates gym profile and starter plans atomically and versions immutable schema", () => {
    expect(api).toContain("gym_setup_workspace");
    expect(integrityMigration).toContain("CREATE OR REPLACE FUNCTION public.gym_setup_workspace");
    expect(packageRegistry).toContain('version: "1.0.1"');
    expect(packageSchema).toContain('"packageVersion": "1.0.1"');
    expect(registrySyncMigration).toContain("'1.0.1'");
  });

  it("normalizes member phone numbers and preserves original consent timestamps", () => {
    expect(api).toContain("const normalizePhone");
    expect(phoneMigration).toContain("UPDATE public.gym_members");
    expect(api).toContain("whatsapp_number:normalizedPhone");
    expect(api).toContain("previous.whatsapp_consent_at");
    expect(api).toContain("WhatsApp reminders are optional");
    expect(api).toContain("if(!data) return json({error:\"The membership plan no longer exists.\"},404)");
    expect(api).toContain("if(!data) return json({error:\"The member no longer exists.\"},404)");
  });

  it("keeps dashboard state in sync without full-page reloads", () => {
    expect(gymPage).toContain("key={JSON.stringify([profile.data,plans.data,members.data");
    expect(workspace).toContain("router.refresh()");
    expect(workspace).not.toContain("window.location.reload()");
    expect(workspace).toContain('role="tab" aria-selected={tab===key}');
    expect(workspace).toContain("No matching members.");
    expect(workspace).toContain("Payment received — manually confirmed");
    expect(workspace).toContain("Already sent");
    expect(workspace).toContain("Resend WhatsApp reminder");
    expect(workspace).toContain("Mark resent");
    expect(reminderResendMigration).toContain("DO UPDATE SET recorded_at=pg_catalog.now()");
  });
});
");
    expect(repair).toContain("GRANT EXECUTE ON FUNCTION public.gym_public_register_member");
    expect(api).toContain(String.raw`/^[^\s@]+@[^\s@]+\.[^\s@]+$/`);
  });

  it("normalizes the Gym profile email validator and prevents QR links before profile setup", () => {
    expect(api).toContain(String.raw`/^[^\s@]+@[^\s@]+\.[^\s@]+$/`);
    expect(workspace).toContain("profile&&joinUrl");
    expect(workspace).toContain("Save your gym details in Settings to activate the member registration QR.");
  });

  it("allows Gym profile email to be blank while requiring a usable location", () => {
    expect(api).toContain('Email is optional.');
    expect(api).toContain('p_email:typeof body.email==="string"?body.email.trim().toLowerCase():""');
    expect(workspace).toContain('Email (optional)');
    expect(workspace).toContain('Location (required)');
  });

  it("renders the saved logo, CTA destinations and CTA visibility", () => {
    expect(template).toContain("header.logoAssetId");
    expect(template).toContain("header.showCta!==false");
    expect(template).toContain("hero.primaryCtaHref");
    expect(template).toContain("hero.secondaryCtaHref");
    expect(template).toContain("actionHref");
    expect(template).toContain("sign\\s*up");
  });

  it("keeps Gym preview membership plans identical to the active public plan catalogue", () => {
    expect(api).toContain('plans:"gym_membership_plans"');
    expect(api).toContain('collection==="plans") query=query.eq("is_active",true)');
    expect(editorWorkspace).toContain('?collection=plans&offset=');
    expect(editorWorkspace).toContain('setTimeout(() => controller.abort(), 20000)');
    expect(editorWorkspace).toContain('window.addEventListener("pageshow", refreshPlans)');
    expect(editorWorkspace).toContain('membershipPlans={membershipPlans}');
    expect(editorWorkspace).toContain('initialAssetUrls={assetUrls} membershipPlans={membershipPlans}');
    expect(previewRenderer).toContain('membershipPlans={membershipPlans}');
    expect(easyEditor).toContain('definition.type === "products" && field.path === "props.items"');
    expect(easyEditor).toContain('window.location.assign(gymManagerHref)');
    expect(editorWorkspace).toContain('gymManagerHref={"/dashboard/sites/"');
    expect(template).toContain('membershipPlansStatus==="loading"');
  });

  it("does not use external stock photos as a public fallback", () => {
    expect(template).not.toContain("images.unsplash.com");
    expect(template).toContain("gym-public-image-placeholder");
  });

  it("uses live database membership plans and never falls back to draft sample prices publicly", () => {
    expect(publicPage).toContain("membershipPlans: Array");
    expect(publicPage).toContain("}> = [];");
    expect(renderer).toContain("membershipPlans = []");
    expect(renderer).toContain("membershipPlans={membershipPlans}");
    expect(template).toContain("Array.isArray(membershipPlans)");
    expect(publicPage).toContain("membershipPlansStatus={membershipPlansStatus}");
    expect(template).toContain("Membership plans are temporarily unavailable");
    expect(template).toContain("No active membership plans are available");
  });

  it("renders editable testimonials, contact channels, opening hours and social links", () => {
    expect(template).toContain('s.type==="testimonials"');
    expect(template).toContain("contact.businessHours");
    expect(template).toContain("contact.whatsapp");
    expect(template).toContain("footer.socialLinks");
    expect(template).toContain("contact.website");
  });

  it("uses an idempotent payment RPC and serializes renewal dates per member", () => {
    expect(api).toContain("p_idempotency_key:body.idempotencyKey");
    expect(api).toContain("export async function GET");
    expect(api).toContain("hasMore:offset+items.length");
    expect(gymWorkspace).toContain("Search all members");
    expect(gymWorkspace).toContain("Load more payments");
    expect(gymWorkspace).toContain("Share link");
    expect(gymWorkspace).toContain("Download QR");
    expect(integrityMigration).toContain("pg_advisory_xact_lock");
    expect(integrityMigration).toContain("FOR UPDATE");
    expect(integrityMigration).toContain("request_fingerprint");
    expect(integrityMigration).toContain("daterange");
  });

  it("requires a published, entitled, non-deletion-pending gym for public registration", () => {
    expect(integrityMigration).toContain("publication.publication_version = s.published_version");
    expect(integrityMigration).toContain("NOT public.is_site_deletion_pending(s.id)");
    expect(integrityMigration).toContain("WhatsApp reminders are optional");
  });

  it("rate-limits public registration by normalized phone", () => {
    expect(rateLimitMigration).toContain("rate_key_hash");
    expect(rateLimitMigration).toContain("attempt_count");
    expect(joinApi).toContain("normalizePhone");
    expect(joinApi).not.toContain("p_rate_key_hash");
    expect(privateRateSecretMigration).toContain("private.gym_registration_rate_secret");
    expect(privateRateSecretMigration).toContain("pg_catalog.sha256");
    expect(removeUnsafeRegistrationOverloadMigration).toContain("DROP FUNCTION IF EXISTS public.gym_public_register_member");
  });

  it("classifies Gym prospects as in-app enquiries in checkout and the catalogue", () => {
    expect(inAppEnquiriesMigration).toContain("enquiries_mode='in-app'");
    expect(billingWorkspace).toContain("In-app enquiry form · rate-limited");
  });

  it("does not send expiry reminders for future renewals", () => {
    expect(reminderMigration).toContain("starts_on<=v_today");
    expect(reminderMigration).toContain("A future renewal is already scheduled");
  });

  it("supports cancellation of pending manual payments without cancelling paid records", () => {
    expect(cancellationMigration).toContain("status IN ('paid','pending','cancelled')");
    expect(cancellationMigration).toContain("gym_cancel_pending_payment");
    expect(cancellationMigration).toContain("v_payment.status<>'pending'");
    expect(api).toContain("gym_cancel_pending_payment");
  });

  it("keeps expired gym owners read-only while preserving their records", () => {
    expect(readOnlyMigration).toContain("gym_members_owner_select");
    expect(readOnlyMigration).toContain("gym_plans_owner_select");
    expect(gymPage).toContain("readOnly={!hasAccess}");
    expect(gymWorkspace).toContain("if (readOnly)");
    expect(gymWorkspace).toContain("Read-only access");
    expect(summaryMigration).toContain("gym_dashboard_summary_readonly");
  });

  it("creates gym profile and starter plans atomically and versions immutable schema", () => {
    expect(api).toContain("gym_setup_workspace");
    expect(integrityMigration).toContain("CREATE OR REPLACE FUNCTION public.gym_setup_workspace");
    expect(packageRegistry).toContain('version: "1.0.1"');
    expect(packageSchema).toContain('"packageVersion": "1.0.1"');
    expect(registrySyncMigration).toContain("'1.0.1'");
  });

  it("normalizes member phone numbers and preserves original consent timestamps", () => {
    expect(api).toContain("const normalizePhone");
    expect(phoneMigration).toContain("UPDATE public.gym_members");
    expect(api).toContain("whatsapp_number:normalizedPhone");
    expect(api).toContain("previous.whatsapp_consent_at");
    expect(api).toContain("WhatsApp reminders are optional");
    expect(api).toContain("if(!data) return json({error:\"The membership plan no longer exists.\"},404)");
    expect(api).toContain("if(!data) return json({error:\"The member no longer exists.\"},404)");
  });

  it("keeps dashboard state in sync without full-page reloads", () => {
    expect(gymPage).toContain("key={JSON.stringify([profile.data,plans.data,members.data");
    expect(workspace).toContain("router.refresh()");
    expect(workspace).not.toContain("window.location.reload()");
    expect(workspace).toContain('role="tab" aria-selected={tab===key}');
    expect(workspace).toContain("No matching members.");
    expect(workspace).toContain("Payment received — manually confirmed");
    expect(workspace).toContain("Already sent");
    expect(workspace).toContain("Resend WhatsApp reminder");
    expect(workspace).toContain("Mark resent");
    expect(reminderResendMigration).toContain("DO UPDATE SET recorded_at=pg_catalog.now()");
  });
});


const completeOverviewMigration = readFileSync(
  new URL("../supabase/migrations/20261223220000_gym_complete_expiry_and_financial_overviews.sql", import.meta.url),
  "utf8",
);

describe("complete Gym overview and expiry coverage", () => {
  it("selects each member's effective latest membership across all records", () => {
    expect(completeOverviewMigration).toContain("gym_membership_expiry_readonly");
    expect(completeOverviewMigration).toContain("SELECT DISTINCT ON (gm.member_id)");
    expect(completeOverviewMigration).toContain("p_status = 'expiring'");
    expect(completeOverviewMigration).toContain("p_status = 'expired'");
    expect(completeOverviewMigration).toContain("LIMIT p_limit OFFSET p_offset");
    expect(gymPage).toContain('p_status: "expiring"');
    expect(gymPage).toContain('p_status: "expired"');
    expect(api).toContain('collection === "expiring" || collection === "expired"');
  });

  it("calculates lifetime payment totals in the database rather than from the latest 50 rows", () => {
    expect(completeOverviewMigration).toContain("gym_dashboard_financial_summary_readonly");
    expect(completeOverviewMigration).toContain("sum(p.amount_inr) FILTER (WHERE p.status = 'paid')");
    expect(gymPage).toContain('supabase.rpc("gym_dashboard_financial_summary_readonly"');
    expect(gymWorkspace).toContain("financialSummary.paid_total_inr");
    expect(gymWorkspace).toContain("financialSummary.pending_count");
    expect(gymWorkspace).not.toContain("Paid total · latest 50");
  });

  it("paginates expiry lists without dropping members outside the first member page", () => {
    expect(gymWorkspace).toContain("loadMoreExpiryRecords");
    expect(gymWorkspace).toContain('collection + "&offset=" + current.length');
    expect(gymWorkspace).toContain("expiredMembers.length<summary.expired");
    expect(gymWorkspace).toContain("expiringMembers.length<summary.expiring_soon");
  });

  it("requires confirmed results for Gym mutations and public registration", () => {
    expect(gymWorkspace).toContain("result.ok !== true");
    expect(gymWorkspace).toContain("paymentRequestKeysRef");
    expect(gymWorkspace).toContain("new Map<string, string>()");
    expect(api).toContain("The payment record could not be confirmed");
    expect(api).toContain("The membership activation could not be confirmed");
    expect(api).toContain("The reminder log could not be confirmed");
    expect(joinApi).toContain("return json({ok:data===true},201)");
    expect(joinForm).toContain("result.ok !== true");
  });

  it("locks Gym changes during pending website deletion while preserving read-only records", () => {
    const deletionGuard = readFileSync(new URL("../supabase/migrations/20261223230000_gym_write_guard_site_deletion.sql", import.meta.url), "utf8");
    expect(deletionGuard).toContain("public.is_site_deletion_pending(s.id)");
    expect(deletionGuard).toContain("public.gym_owner_write_allowed(site_id)");
    expect(api).toContain("A website deletion request is pending");
    expect(gymPage).toContain('readOnlyReason={deletionPending ? "deletion-pending" : "subscription-expired"}');
    expect(gymPage).toContain("?? null");
    expect(gymWorkspace).toContain("No active access");
    expect(gymWorkspace).toContain('readOnlyReason === "deletion-pending"');
    expect(gymWorkspace).toContain("Cancel deletion to manage reminders");
  });


  it("updates the reminder audit timestamp when a reminder is marked resent", () => {
    expect(reminderResendMigration).toContain("ON CONFLICT (membership_id, reminder_type)");
    expect(reminderResendMigration).toContain("DO UPDATE SET recorded_at = EXCLUDED.recorded_at");
    expect(reminderResendMigration).toContain("RETURNING id INTO v_log_id");
    expect(gymWorkspace).toContain("Mark resent");
  });

});