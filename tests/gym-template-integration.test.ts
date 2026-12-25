import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createUniversalSimpleEditingManifest } from "../src/site-studio/editor/simple-editor-manifest-adapter.js";
import { resolveSimpleEditorPreviewSelection } from "../src/site-studio/editor/simple-editor-preview-selection.js";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import GymMembershipTemplate from "../src/features/templates/packages/gym-membership-manager/v1/Template.jsx";
import { getWhatsAppActionState, buildWhatsAppHref } from "../src/features/gym/whatsapp";

const template = readFileSync(new URL("../src/features/templates/packages/gym-membership-manager/v1/Template.jsx", import.meta.url), "utf8");
const gymDefaultDocument = readFileSync(new URL("../src/features/templates/packages/gym-membership-manager/v1/default-document.json", import.meta.url), "utf8");
const gymTemplateStyles = readFileSync(new URL("../src/features/templates/packages/gym-membership-manager/v1/styles.css", import.meta.url), "utf8");
const gymWorkspaceStyles = readFileSync(new URL("../src/features/gym/gym-workspace.css", import.meta.url), "utf8");
const siteTrialCountdown = readFileSync(new URL("../src/features/sites/site-trial-countdown.tsx", import.meta.url), "utf8");
const gymJoinStyles = readFileSync(new URL("../src/features/gym/gym-join.css", import.meta.url), "utf8");
const publicPage = readFileSync(new URL("../src/app/s/[siteId]/page.tsx", import.meta.url), "utf8");
const publicSite = readFileSync(new URL("../src/server/sites/public-site.ts", import.meta.url), "utf8");
const renderer = readFileSync(new URL("../src/features/templates/published-template-renderer.tsx", import.meta.url), "utf8");
const previewRenderer = readFileSync(new URL("../src/features/templates/template-renderers.tsx", import.meta.url), "utf8");
const editorWorkspace = readFileSync(new URL("../src/features/templates/original-editor-workspace.tsx", import.meta.url), "utf8");
const api = readFileSync(new URL("../src/app/api/gym/[siteId]/route.ts", import.meta.url), "utf8");
const page = readFileSync(new URL("../src/app/dashboard/sites/[siteId]/gym/page.tsx", import.meta.url), "utf8");
const joinApi = readFileSync(new URL("../src/app/api/gym/[siteId]/join/route.ts", import.meta.url), "utf8");
const joinForm = readFileSync(new URL("../src/features/gym/gym-join-form.tsx", import.meta.url), "utf8");
const joinPage = readFileSync(new URL("../src/app/gym/[siteId]/join/page.tsx", import.meta.url), "utf8");
const manualReminderMigration = readFileSync(new URL("../supabase/migrations/20261224100000_flexible_manual_gym_reminders.sql", import.meta.url), "utf8");
const exactMembershipReminderMigration = readFileSync(new URL("../supabase/migrations/20261225120000_gym_exact_membership_manual_reminders.sql", import.meta.url), "utf8");
const paymentRequestRecoveryMigration = readFileSync(new URL("../supabase/migrations/20261225121000_gym_payment_request_recovery.sql", import.meta.url), "utf8");
const paymentTermsMigration = readFileSync(new URL("../supabase/migrations/20261225122000_gym_immutable_payment_terms_and_period_rpcs.sql", import.meta.url), "utf8");
const atomicReminderMigration = readFileSync(new URL("../supabase/migrations/20261225124000_gym_atomic_manual_reminder_result.sql", import.meta.url), "utf8");
const paymentRecoveryExpiryMigration = readFileSync(new URL("../supabase/migrations/20261225125000_gym_payment_recovery_readonly_after_expiry.sql", import.meta.url), "utf8");
const bootstrapSnapshotMigration = readFileSync(new URL("../supabase/migrations/20261225130000_gym_dashboard_bootstrap_consistent_snapshot.sql", import.meta.url), "utf8");
const monthlyFinancialMigration = readFileSync(new URL("../supabase/migrations/20261225140000_gym_monthly_financial_summary.sql", import.meta.url), "utf8");
const phonePrefixMigration = readFileSync(new URL("../supabase/migrations/20261225131000_gym_member_phone_trunk_prefix.sql", import.meta.url), "utf8");
const membershipTermsSnapshotMigration = readFileSync(new URL("../supabase/migrations/20261225132000_gym_membership_term_snapshots.sql", import.meta.url), "utf8");
const memberSummarySnapshotMigration = readFileSync(new URL("../supabase/migrations/20261225133000_gym_member_summary_plan_snapshots.sql", import.meta.url), "utf8");
const gymTemplateVersionMigration = readFileSync(new URL("../supabase/migrations/20261225141000_gym_template_schema_1_0_2.sql", import.meta.url), "utf8");
const whatsappCommunicationMigration = readFileSync(new URL("../supabase/migrations/20261225142000_gym_whatsapp_communication_consent_and_history.sql", import.meta.url), "utf8");
const memberSummaryMigration = readFileSync(new URL("../supabase/migrations/20261224101000_gym_member_latest_membership_summary.sql", import.meta.url), "utf8");
const integrityMigration = readFileSync(new URL("../supabase/migrations/20261223071057_gym_integrity_and_registration.sql", import.meta.url), "utf8");
const registrySyncMigration = readFileSync(new URL("../supabase/migrations/20261223071307_sync_gym_registry_defaults.sql", import.meta.url), "utf8");
const packageRegistry = readFileSync(new URL("../src/features/templates/template-registry.ts", import.meta.url), "utf8");
const packageSchema = readFileSync(new URL("../src/features/templates/packages/gym-membership-manager/v1/source-schema.json", import.meta.url), "utf8");
const easyEditor = readFileSync(new URL("../src/site-studio/editor/EasyEditingTemplateEditor.jsx", import.meta.url), "utf8");
const easyEditorStyles = readFileSync(new URL("../src/site-studio/editor/easy-editing.css", import.meta.url), "utf8");
const guidedStudio = readFileSync(new URL("../src/site-studio/editor/guided-studio.js", import.meta.url), "utf8");
const flowContent = readFileSync(new URL("../src/site-studio/editor/flow-content.js", import.meta.url), "utf8");
const rateLimitMigration = readFileSync(new URL("../supabase/migrations/20261223071523_gym_registration_rate_limit.sql", import.meta.url), "utf8");
const readOnlyMigration = readFileSync(new URL("../supabase/migrations/20261223071623_gym_read_only_expired_access.sql", import.meta.url), "utf8");
const reminderMigration = readFileSync(new URL("../supabase/migrations/20261223071810_gym_reminder_membership_selection.sql", import.meta.url), "utf8");
const cancellationMigration = readFileSync(new URL("../supabase/migrations/20261223072016_gym_pending_payment_cancellation.sql", import.meta.url), "utf8");
const summaryMigration = readFileSync(new URL("../supabase/migrations/20261223072719_gym_readonly_dashboard_summary.sql", import.meta.url), "utf8");
const originalReminderResendMigration = readFileSync(new URL("../supabase/migrations/20261223072759_gym_reminder_resend_marker.sql", import.meta.url), "utf8");
const phoneMigration = readFileSync(new URL("../supabase/migrations/20261223072625_normalize_existing_gym_phone_numbers.sql", import.meta.url), "utf8");
const removeUnsafeRegistrationOverloadMigration = readFileSync(new URL("../supabase/migrations/20261223073023_remove_unsafe_gym_registration_overload.sql", import.meta.url), "utf8");
const privateRateSecretMigration = readFileSync(new URL("../supabase/migrations/20261223074608_gym_private_registration_rate_secret.sql", import.meta.url), "utf8");
const inAppEnquiriesMigration = readFileSync(new URL("../supabase/migrations/20261223072344_gym_in_app_enquiries.sql", import.meta.url), "utf8");
const billingWorkspace = readFileSync(new URL("../src/features/billing/billing-workspace.tsx", import.meta.url), "utf8");
const gymPage = readFileSync(new URL("../src/app/dashboard/sites/[siteId]/gym/page.tsx", import.meta.url), "utf8");
const gymWorkspace = readFileSync(new URL("../src/features/gym/gym-workspace.tsx", import.meta.url), "utf8");
const editor = readFileSync(new URL("../src/site-studio/editor/EasyEditingTemplateEditor.jsx", import.meta.url), "utf8");
const workspace = readFileSync(new URL("../src/features/gym/gym-workspace.tsx", import.meta.url), "utf8");

describe("Gym template preview text editing", () => {
  it("uses explicit Gym registration and safe membership enquiry destinations", () => {
    expect(template).toContain('href={siteId?"/gym/"+encodeURIComponent(siteId)+"/join":navHref(header.ctaHref||"#sec_products")}');
    expect(template).toContain('sections.some(s=>s.type==="contact_info")?"#gym-contact":contactWhatsappDigits');
    expect(template).toContain("contactEmailHref||(contactPhoneDigits?");
  });
  it("provides an original transparent Gym starter hero when no photo is uploaded", () => {
    expect(template).toContain("/template-assets/gym-membership-manager/hero-athlete.svg");
    expect(template).toContain('data-has-image={Boolean(assetUrls[hero.heroImageAssetId]||editorMode||!hero.heroImageAssetId)}');
    expect(template).toContain('fit={hero.imageStyle==="cutout"||!hero.heroImageAssetId?"contain":"cover"}');
  });

  it("respects Gym header and hero visibility and validates contact links", () => {
    expect(editor).toContain("the two profiles do not sync automatically");
    expect(gymWorkspaceStyles).not.toContain("@import url(");
    expect(gymJoinStyles).not.toContain("@import url(");
    expect(template).toContain('{sections.some(s=>s.type==="header"||s.type==="hero")?<div className="gym-public-hero-wrap"');
    expect(template).toContain('{sections.some(s=>s.type==="header")?<header className="gym-public-nav"');
    expect(template).toContain('{sections.some(s=>s.type==="hero")?<div className="gym-public-hero-grid"');
    expect(template).toContain("function internationalPhoneDigits(value)");
    expect(template).toContain('href={"tel:+"+contactPhoneDigits}');
    expect(template).toContain("href={contactEmailHref}");
    expect(template).toContain('href={"https://wa.me/"+contactWhatsappDigits}');
    expect(gymTemplateStyles).not.toContain("@import url(");
    expect(gymTemplateStyles).toContain(".gym-public-nav nav{display:flex;flex:1 1 auto;min-width:0;gap:12px;overflow-x:auto");
    expect(gymTemplateStyles).toContain('.gym-public-hero[data-hero-visible="false"]');
  });
  it("protects public Gym registration from repeat submits and explains consent", () => {
    expect(joinForm).toContain("submitLockRef.current)return");
    expect(joinForm).toContain('gymName.trim().slice(0,1).toUpperCase()');
    expect(joinForm).toContain("brandLogoUrl");
    expect(joinForm).toContain("--gym-join-accent");
    expect(joinPage).toContain("getPublicSitePublication(siteId)");
    expect(joinPage).toContain("publication.assetIds.includes(candidateLogoAssetId)");
    expect(joinPage).toContain("gym.accent");
    expect(joinForm).toContain("gym-join-privacy");
    expect(joinForm).toContain("Registration received");
    expect(joinForm).toContain('href={"/s/"+encodeURIComponent(siteId)}');
    expect(joinForm).toContain("does not activate a membership");
  });
  it("focuses the member form from the dashboard add-member action and avoids duplicate retry controls", () => {
    expect(workspace).toContain("function openMemberForm()");
    expect(workspace).toContain("onClick={openMemberForm}");
    expect(workspace).toContain('document.getElementById("gym-add-member-name")?.focus()');
    expect(workspace).toContain('<details id="gym-add-member-form" className="gym-member-add-details"');
    expect(workspace).toContain("setMemberFormOpen(true)");
    expect(workspace).toContain('id="gym-add-member-name"');
    expect(workspace).toContain("!error && tabLoadError && failedTab===tab");
  });
  it("keeps Gym registration QR actions to open, share/copy and one download", () => {
    expect(workspace).toContain("Share / copy link");
    expect(workspace).toContain("Download QR image");
    expect(workspace).not.toContain("Download QR</button>");
    expect(workspace).not.toContain(">Copy link</button>");
    expect(workspace).toContain("else await copyJoinLink()");
  });
  it("makes dashboard summary metrics actionable", () => {
    expect(workspace).toContain('className="gym-stat-card" onClick={()=>setTab("members")}');
    expect(workspace).toContain('className="gym-stat-card" onClick={()=>setTab("expiring")}');
    expect(workspace).toContain('className="gym-stat-card" onClick={()=>setTab("payments")}');
    expect(workspace).toContain("Collected this month");
    expect(workspace).toContain("Outstanding payments");
    expect(workspace).toContain("Unpaid records");
    expect(workspace).toContain("Membership overview");
    expect(workspace).toContain("Financial overview");
    expect(workspace).toContain('collection: "payments", apply: result => { setPayments(result.items as Payment[])');
  });
  it("keeps dashboard payment and renewal quick actions available before lazy records load", () => {
    expect(workspace).toContain('className="gym-quick-actions"');
    expect(workspace).toContain('onClick={()=>{setSelectedMember("");setMemberSelector("");setPaymentDraft(current=>({...current,status:""}));setTab("payments");}}>Record payment</button>');
    expect(workspace).toContain('onClick={()=>{setSelectedMember("");setMemberSelector("");setTab("expiring");}}>Review renewals</button>');
    expect(workspace).not.toContain('disabled={readOnly||!paymentMemberOptions.length}');
    expect(workspace).not.toContain('disabled={readOnly||!members.length}');
  });

  it("filters loaded payment history by query and status", () => {
    expect(workspace).toContain("const filteredPayments = useMemo(() =>");
    expect(workspace).toContain("paymentStatusFilter !== \"all\"");
    expect(workspace).toContain("Search loaded payments");
    expect(workspace).toContain("dateTimeLabel(payment.paid_at??payment.cancelled_at??payment.created_at,true)");
  });

  it("requires an explicit payment choice and a server preview before saving", () => {
    expect(workspace).toContain('status: ""');
    expect(workspace).toContain('value="paid" checked={paymentDraft.status==="paid"}');
    expect(workspace).toContain('value="pending" checked={paymentDraft.status==="pending"}');
    expect(workspace).toContain("Preview membership dates");
    expect(workspace).toContain('paymentDraft.status==="pending"?"Expected payment method":"Payment method"');
    expect(workspace).toContain("This is only the expected method. No payment is marked as received until you confirm it.");
    expect(workspace).toContain("paymentDraft.status !== \"paid\" && paymentDraft.status !== \"pending\"");
    expect(workspace).toContain("A pending payment does not activate a membership.");
  });

  it("offers clear next actions after member registration and responsive payment history", () => {
    expect(workspace).toContain("newlyAddedMember");
    expect(workspace).toContain("Record payment received");
    expect(workspace).toContain("Record payment due later");
    expect(workspace).toContain("Finish later");
    expect(workspace).toContain("gym-payment-cards");
    expect(gymWorkspaceStyles).toContain(".gym-payment-cards{display:none}");
    expect(gymWorkspaceStyles).toContain(".gym-payment-table-wrap{display:none}");
  });

  it("formats Gym trial and subscription dates in the same India timezone during hydration", () => {
    expect(siteTrialCountdown).toContain('timeZone: "Asia/Kolkata"');
    expect(gymWorkspace).toContain('dateStyle: "medium", timeZone: "Asia/Kolkata"');
  });

  it("prepares pending-payment reminders only when general WhatsApp consent exists", () => {
    expect(gymWorkspace).toContain("function preparePaymentReminder(payment: Payment)");
    expect(gymWorkspace).toContain("if (!member.whatsapp_general_consent)");
    expect(gymWorkspace).toContain("Prepare reminder");
    expect(gymWorkspace).toContain("No message is sent automatically.");
  });

  it("offers acknowledgements only for confirmed payments and labels them correctly", () => {
    expect(gymWorkspace).toContain("function downloadPaymentAcknowledgement(payment: Payment)");
    expect(gymWorkspace).toContain('payment.status !== "paid" || !payment.paid_at');
    expect(gymWorkspace).toContain("PAYMENT ACKNOWLEDGEMENT");
    expect(gymWorkspace).toContain("It is not a GST tax invoice.");
    expect(gymWorkspace).toContain("Download acknowledgement");
  });

  it("filters payment history by method and Indian calendar date range", () => {
    expect(workspace).toContain("paymentMethodFilter");
    expect(workspace).toContain("paymentMemberFilter");
    expect(workspace).toContain("paymentFromDate");
    expect(workspace).toContain("paymentToDate");
    expect(workspace).toContain('today(payment.paid_at ?? payment.created_at)');
    expect(workspace).toContain("Search and filters apply to the");
  });
  it("reuses the same manual reminder idempotency key after an uncertain request", () => {
    expect(workspace).toContain("reminderRequestKeysRef.current.get(membership.id) ?? crypto.randomUUID()");
    expect(workspace).toContain("reminderRequestKeysRef.current.set(membership.id, requestKey)");
    expect(workspace).toContain("reminderRequestKeysRef.current.delete(membership.id)");
  });

  it("resolves visible copy to its owning section, including text repeated in the footer", () => {
    const schema = JSON.parse(packageSchema);
    const document = JSON.parse(gymDefaultDocument);
    const hero = document.sections.find((section: { type: string }) => section.type === "hero")!;
    hero.props.reviewRating = 4.8;
    hero.props.reviewCount = 120;
    hero.props.avatarOneAssetId = "avatar_one";
    document.sections.find((section: { type: string }) => section.type === "testimonials")!.props.items = [
      { id: "member_quote", quote: "Great coaching", authorName: "Member", authorRole: "Member" },
    ];
    document.sections.find((section: { type: string }) => section.type === "contact_info")!.props.businessHours = [
      { id: "weekday_hours", days: "Mon–Fri", hours: "6 AM–10 PM" },
    ];
    document.sections.find((section: { type: string }) => section.type === "footer")!.props.socialLinks = [
      { id: "instagram", title: "Instagram", url: "https://instagram.com/example" },
    ];
    const manifest = createUniversalSimpleEditingManifest({
      ...schema,
      packageId: "tpl_gym_membership_manager_v1",
      name: "Gym Membership Manager",
    }, document);
    const cases = [
      ["header", "props.brandName"],
      ["header", "props.logoAssetId"],
      ["hero", "props.heroImageAssetId"],
      ["about", "props.imageAssetId"],
      ["services", "props.items.@service_personal.assetId"],
      ["header", "props.navItems.@nav_about.title"],
      ["hero", "props.headline"],
      ["hero", "props.reviewRating"],
      ["hero", "props.reviewCount"],
      ["hero", "props.reviewLabel"],
      ["hero", "props.reviewCaption"],
      ["hero", "props.avatarOneAssetId"],
      ["hero", "props.secondaryCtaLabel"],
      ["services", "props.title"],
      ["services", "props.items.@service_personal.title"],
      ["services", "props.allServicesLabel"],
      ["services", "props.eyebrow"],
      ["products", "props.eyebrow"],
      ["products", "props.planLabel"],
      ["products", "props.enquiryCtaLabel"],
      ["products", "props.plansEmptyLabel"],
      ["contact_info", "props.contactEyebrow"],
      ["contact_info", "props.title"],
      ["contact_info", "props.nameLabel"],
      ["contact_info", "props.phoneLabel"],
      ["contact_info", "props.emailLabel"],
      ["contact_info", "props.messageLabel"],
      ["contact_info", "props.consentLabel"],
      ["contact_info", "props.submitLabel"],
      ["contact_info", "props.successMessage"],
      ["about", "props.highlights.@coach_support.value"],
      ["products", "props.title"],
      ["testimonials", "props.title"],
      ["testimonials", "props.items.@member_quote.quote"],
      ["testimonials", "props.items.@member_quote.authorName"],
      ["contact_info", "props.noteTitle"],
      ["contact_info", "props.businessHours.@weekday_hours.days"],
      ["contact_info", "props.businessHours.@weekday_hours.hours"],
      ["footer", "props.tagline"],
      ["footer", "props.socialLinks.@instagram.title"],
    ];
    for (const [sectionType, path] of cases) {
      const section = document.sections.find((item: { type: string }) => item.type === sectionType)!;
      expect(resolveSimpleEditorPreviewSelection(manifest, document, section.id, path), sectionType + " " + path).not.toBeNull();
    }
    expect(easyEditor).toContain('target.closest?.("[data-section-id]")');
    expect(easyEditor).toContain('target.getAttribute?.("data-av-section-id")');
    expect(template).toContain('data-section-id={sections.find(s=>s.type==="testimonials")?.id}');
    expect(template).toContain('data-section-id={sections.find(s=>s.type==="hero")?.id}');
    expect(template).toContain('data-av-path="props.logoAssetId"');
    expect(template).toContain('data-av-path={"props.items.@"+item.id+".quote"}');
    expect(template).toContain('data-av-path={"props.businessHours.@"+h.id+".days"}');
    expect(template).toContain('data-av-path={"props.socialLinks.@"+link.id+".title"}');
    expect(template).toContain("data-av-path=\"props.allServicesLabel\"");
    expect(template).toContain("data-av-path=\"props.planLabel\"");
    expect(template).toContain("data-av-path=\"props.contactEyebrow\"");
    expect(template).toContain("data-av-path=\"props.websiteLabel\"");
    expect(template).toContain("data-av-path=\"props.openingHoursLabel\"");
    expect(template).toContain("data-av-path=\"props.whatsappLabel\"");
    expect(template).toContain("data-av-path=\"props.nameLabel\"");
    expect(template).toContain("data-av-path=\"props.phoneLabel\"");
    expect(template).toContain("data-av-path=\"props.emailLabel\"");
    expect(template).toContain("data-av-path=\"props.messageLabel\"");
    expect(template).toContain("data-av-path=\"props.consentLabel\"");
    expect(template).toContain("data-av-path=\"props.submitLabel\"");
    expect(template).toContain("data-av-path=\"props.successMessage\"");
    expect(template).toContain('data-av-path={"props.items.@"+item.id+".title"}');
    expect(template).toContain('data-av-readonly="gym-membership-plans"');
    expect(template).toContain('data-av-path="props.enquiryCtaLabel"');
    expect(template).toContain('data-av-path={membershipPlansStatus==="unavailable"?"props.plansUnavailableLabel"');
    expect(template).toContain('data-av-path="props.title">{contact.title||"Visit Your Gym"}</h2>');
    expect(template).not.toContain('data-av-path={"props.items.@"+plan.id+".title"}');
    expect(easyEditor).toContain('Membership names, prices and durations are managed in Gym Manager.');
  });
});

  it("renders editable targets for every visitor-facing Gym copy field", () => {
    const document = JSON.parse(gymDefaultDocument);
    const byType = (type: string) => document.sections.find((section: { type: string }) => section.type === type)!;
    byType("hero").props.reviewRating = 4.8;
    byType("hero").props.reviewCount = 120;
    byType("hero").props.avatarOneAssetId = "avatar_one";
    byType("testimonials").enabled = true;
    byType("testimonials").props.items = [{ id: "member_quote", quote: "Great coaching", authorName: "Member", authorRole: "Member" }];
    byType("contact_info").props.businessHours = [{ id: "weekday_hours", days: "Mon–Fri", hours: "6 AM–10 PM" }];
    byType("contact_info").props.website = "https://example.com";
    byType("contact_info").props.whatsapp = "+919876543210";
    byType("footer").props.socialLinks = [{ id: "instagram", title: "Instagram", url: "https://instagram.com/example" }];
    const html = renderToStaticMarkup(createElement(GymMembershipTemplate, {
      document, preview: true, editorMode: true, assetUrls: { avatar_one: "/avatar.png" }, siteId: "11111111-1111-4111-8111-111111111111",
      membershipPlans: [{ id: "live_plan", name: "Monthly", duration_months: 1, price_inr: 1500 }],
      membershipPlansStatus: "loaded",
    }));
    for (const path of [
      "props.brandName", "props.logoAssetId", "props.tagline", "props.navItems.@nav_about.title",
      "props.ctaLabel", "props.eyebrow", "props.headline", "props.subheadline", "props.primaryCtaLabel",
      "props.reviewRating", "props.reviewCount", "props.reviewLabel", "props.reviewCaption",
      "props.avatarOneAssetId", "props.secondaryCtaLabel", "props.heroImageAssetId", "props.title", "props.allServicesLabel",
      "props.items.@service_personal.title", "props.items.@service_personal.description",
      "props.items.@service_personal.assetId", "props.highlights.@coach_support.value",
      "props.enquiryCtaLabel", "props.planLabel", "props.items.@member_quote.quote",
      "props.noteTitle", "props.nameLabel", "props.phoneLabel", "props.emailLabel",
      "props.messageLabel", "props.consentLabel", "props.submitLabel", "props.websiteLabel",
      "props.openingHoursLabel", "props.businessHours.@weekday_hours.days",
      "props.businessHours.@weekday_hours.hours", "props.whatsappLabel",
      "props.socialLinks.@instagram.title", "props.copyrightText",
    ]) {
      expect(html, path).toContain('data-av-path="' + path + '"');
    }
    expect(html).toContain('data-layout="cinematic"');
    expect(html).toContain('data-mobile-image-position="below"');
    expect(html).toContain('data-av-section-id="sec_services"');
    expect(html).toContain("gym-public-image--cutout");
    expect(template).toContain('data-av-path="props.proofTitle"');
    expect(template).toContain('data-av-path="props.proofSubtitle"');
    const emptyPlansHtml = renderToStaticMarkup(createElement(GymMembershipTemplate, {
      document, preview: true, editorMode: true, assetUrls: {}, membershipPlans: [],
      membershipPlansStatus: "unavailable",
    }));
    expect(emptyPlansHtml).toContain('data-av-path="props.plansUnavailableLabel"');
  });

describe("Gym Membership Manager integration contract", () => {
  it("protects manual Gym payment recording against duplicate taps and preserves retry context", () => {
    expect(gymWorkspace).toContain("paymentSubmittingRef.current || busy");
    expect(gymWorkspace).toContain("crypto.subtle.digest");
    expect(gymWorkspace).toContain("This browser cannot prepare a secure payment request");
    expect(gymWorkspace).toContain('setPaymentDraft({ paymentMethod: "cash", status: "", startsOn: "", note: "" })');
    expect(gymWorkspace).toContain("if (!result) return;");
  });

  it("uses complete server-authoritative membership summaries for paginated member lists", () => {
    expect(memberSummaryMigration).toContain("SELECT DISTINCT ON (gm.member_id)");
    expect(memberSummaryMigration).toContain("pg_catalog.count(*)::bigint AS membership_count");
    expect(memberSummaryMigration).toContain("pg_catalog.cardinality(p_member_ids) NOT BETWEEN 1 AND 100");
    expect(memberSummaryMigration).toContain("s.user_id = v_owner");
    expect(memberSummaryMigration).toContain("GRANT EXECUTE ON FUNCTION public.gym_member_latest_memberships_readonly(uuid, uuid[]) TO authenticated");
    expect(api).toContain('supabase.rpc("gym_member_latest_memberships_readonly"');
    expect(api).toContain("membership_summary: summaryByMember.get(member.id) ?? null");
    expect(gymWorkspace).toContain("member.membership_summary");
    expect(gymWorkspace).toContain("historyCount=member.membership_summary?.membership_count??history.length");
  });

  it("keeps unavailable dashboard aggregates distinct from genuine zero values", () => {
    expect(gymPage).toContain("const summaryValues = bootstrap.summary &&");
    expect(gymPage).toContain("const financialValues = bootstrap.financial &&");
    expect(gymPage).toContain("initialLoadWarning={initialLoadWarning}");
    expect(gymPage).toContain("} : null}");
    expect(gymWorkspace).toContain('summary ? summary.total_members : "Unavailable"');
    expect(gymWorkspace).toContain('financialSummary ? money(financialSummary.paid_total_inr) : "Unavailable"');
    expect(gymWorkspace).toContain("Membership totals unavailable");
  });

  it("keeps expiry records visible but disables reminder recording when metadata is unavailable", () => {
    expect(api).toContain("reminderMetadataAvailable = false");
    expect(api).toContain("reminder_metadata_available: reminderMetadataAvailable");
    expect(gymWorkspace).toContain("membership.reminder_metadata_available === false");
    expect(gymWorkspace).toContain("Reminder history unavailable. Refresh before recording another reminder.");
  });

  it("does not fail dashboard bootstrap when secondary reminder metadata is unavailable", () => {
    expect(gymPage).toContain('rpc("gym_dashboard_bootstrap"');
    expect(gymPage).toContain("reminder_metadata_available: row.reminder_metadata_available !== false");
    expect(gymPage).not.toContain("Gym reminder history could not be verified. Refresh the dashboard to try again.");
  });

  it("returns public registration success only after a confirmed RPC result", () => {
    expect(joinApi).toContain("if(data!==true) return json({error:");
    expect(joinApi).toContain("return json({ok:true,message:");
    expect(joinApi).toContain("},202);");
    expect(joinApi).not.toContain("\\n  return json({ok:true},201)");
  });

  it("uses saved Gym identity instead of the starter brand and keeps empty image prompts editor-only", () => {
    expect(gymDefaultDocument).not.toContain("Peak Fitness");
    expect(gymDefaultDocument).toContain('"brandName": "Your Gym"');
    expect(template).toContain('isDefaultGymName=!storedGymName||/^(your gym|peak fitness)$/i.test(storedGymName)');
    expect(template).toContain('String(document?.site?.title||"").trim()||"Your Gym"');
    expect(template).toContain('isDefaultCopyright=!storedCopyright||');
    expect(template).toContain('copyrightText=isDefaultCopyright?');
    expect(template).toContain("editorMode?");
    expect(template).toContain("gym-public-image--editor-empty");
    expect(template).toContain('hero.proofTitle||"Training built around you"');
    expect(template).toContain("products.defaultPlanDescription");
    expect(packageSchema).toContain('"proofTitle"');
    expect(packageSchema).toContain('"defaultPlanDescription"');
    expect(packageSchema).toContain('"itemLabel": "Membership plan"');
    expect(packageSchema).toContain('"label": "Plan name"');
    expect(gymDefaultDocument).toContain('"proofTitle": "Training built around you"');
    expect(gymDefaultDocument).toContain('"defaultPlanDescription": "Membership access for your fitness routine."');
    expect(template).not.toContain("var(--background");
    expect(template).toContain("onError={()=>setFailedSource(src)}");
    expect(template).toContain("const failed=Boolean(src&&failedSource===src)");
    expect(template).toContain("This photo could not be loaded");
    expect(template).toContain("Boolean((id&&!src)||failed)");
    expect(template).toContain('data-has-hero-image={Boolean(assetUrls[hero.heroImageAssetId]||editorMode||!hero.heroImageAssetId)}');
    expect(template).toContain('data-has-image={Boolean(assetUrls[about.imageAssetId])}');
    expect(gymTemplateStyles).toContain(".gym-public-image--empty { display: none; }");
    expect(gymTemplateStyles).toContain(".gym-public-hero-grid:has(.gym-public-image--empty)");
    expect(gymTemplateStyles).toContain(".gym-public-about:has(.gym-public-image--empty)");
    expect(gymTemplateStyles).not.toContain(':root[data-theme="light"] .gym-public');
    expect(gymTemplateStyles).toContain(".gym-public .gym-public-enquiry input");
    expect(easyEditorStyles).toContain(".flow-smart-start details li{");
    expect(easyEditorStyles).toContain("background:var(--easy-soft);color:var(--easy-ink)");
    expect(easyEditorStyles).toContain(".flow-studio-dock--gym { grid-template-columns: repeat(5");
    expect(easyEditorStyles).not.toContain("body:has(.easy-editing[data-flow-edition=\"true\"]) .bmw-global-theme-toggle");
    expect(gymTemplateStyles).toContain('.gym-public-hero-grid[data-has-image="false"]');
    expect(gymTemplateStyles).toContain('.gym-public-about[data-has-image="false"]');
    expect(gymTemplateStyles).toContain(".gym-public-image--editor-empty");
  });

  it("includes Gym in the shared guided editor and palette system", () => {
    expect(easyEditor).toContain('manifest.packageId === "tpl_gym_membership_manager_v1"');
    expect(easyEditor).toContain("const flowEnabled =");
    expect(guidedStudio).toContain('id:"midnight"');
    expect(guidedStudio).toContain('id:"arctic"');
    expect(guidedStudio).toContain('"gym.palette"');
    expect(flowContent).toContain('"tpl_gym_membership_manager_v1"');
    expect(flowContent).toContain('gym?"Gym name"');
    expect(template).toContain('themeTokens["gym.accent"]');
  });

  it("keeps Gym 1.0.0 and 1.0.1 publications renderable after the 1.0.2 package update", () => {
    expect(publicSite).toContain('["1.0.0", "1.0.1"].includes(row.template_version)');
    expect(publicSite).toContain('template?.manifest.version === "1.0.2"');
    expect(publicSite).toContain('contentSchemaVersion === 2');
  });

  it("uses SQL-safe digit extraction for Gym profile and public registration phone numbers", () => {
    const repair = readFileSync(new URL("../supabase/migrations/20261223094000_fix_gym_phone_normalization.sql", import.meta.url), "utf8");
    expect(repair).toContain("regexp_replace(p_whatsapp_number, '[^0-9]', '', 'g')");
    expect(repair).toContain("regexp_replace(p_whatsapp, '[^0-9]', '', 'g')");
    expect(repair).toContain("GRANT EXECUTE ON FUNCTION public.gym_public_register_member");
    const optionalEmail = readFileSync(new URL("../supabase/migrations/20261223154217_gym_profile_optional_email.sql", import.meta.url), "utf8");
    expect(optionalEmail).toContain("regexp_replace(p_whatsapp_number, '[^0-9]', '', 'g')");
    expect(optionalEmail).toContain("v_phone IS NULL");
    expect(repair).toContain("v_phone !~ '^[+][1-9][0-9]{7,14}$'");
    expect(api).toContain(String.raw`/^[^\s@]+@[^\s@]+\.[^\s@]+$/`);
    expect(workspace).toContain("profile&&joinUrl");
    expect(workspace).toContain("Complete and save your gym name, WhatsApp number and location in Settings to enable registration.");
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
    expect(api).toContain("hasMore: count !== null && offset + items.length < count");
    expect(gymWorkspace).toContain("Search all members");
    expect(gymWorkspace).toContain("Load more payments");
    expect(gymWorkspace).toContain("Share / copy link");
    expect(gymWorkspace).toContain("Download QR");
    expect(gymWorkspace).toContain("downloadRegistrationQrPng");
    expect(gymWorkspace).toContain('anchor.download="gym-registration-qr.png"');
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
    expect(billingWorkspace).toContain("Website enquiry form · fair-use limit");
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
    expect(packageRegistry).toContain('version: "1.0.2"');
    expect(packageSchema).toContain('"packageVersion": "1.0.2"');
    expect(registrySyncMigration).toContain("'1.0.1'");
    expect(gymTemplateVersionMigration).toContain("'1.0.2'");
    expect(gymTemplateVersionMigration).toContain("UPDATE public.sites");
  });

  it("normalizes member phone numbers and preserves original consent timestamps", () => {
    expect(api).toContain("const normalizePhone");
    expect(phoneMigration).toContain("UPDATE public.gym_members");
    expect(api).toContain("whatsapp_number:normalizedPhone");
    expect(api).toContain("previous.whatsapp_consent_at");
    expect(api).toContain("previous.whatsapp_number === normalizedPhone");
    expect(api).toContain("WhatsApp reminders are optional");
    expect(api).toContain("if(!data) return json({error:\"The membership plan no longer exists.\"},404)");
    expect(api).toContain("if(!data) return json({error:\"The member no longer exists.\"},404)");
  });

  it("allows same-origin Gym GET reads without Origin while preserving POST origin checks and explaining active-plan conflicts", () => {
    const getHandler = api.split("export async function GET")[1]?.split("export async function POST")[0] ?? "";
    const postHandler = api.split("export async function POST")[1] ?? "";
    expect(getHandler).toContain('request.headers.has("origin") && !isSameOriginRequest(request)');
    expect(postHandler).toContain("isSameOriginRequest(request)");
    expect(api).toContain("gym_membership_plans_active_name_unique");
    expect(api).toContain("Another active plan already uses this name.");
    expect(api).toContain("Rename one of the plans or disable the other plan");
  });

  it("ignores stale Gym member-search responses after a newer search or query edit", () => {
    expect(gymWorkspace).toContain("const memberSearchRequestIdRef = useRef(0)");
    expect(gymWorkspace).toContain("const requestId=++memberSearchRequestIdRef.current");
    expect(gymWorkspace).toContain("if(requestId!==memberSearchRequestIdRef.current) return");
    expect(gymWorkspace).toContain("memberSearchRequestIdRef.current++");
    expect(gymWorkspace).toContain("setLoadingMore(false)");
    expect(gymWorkspace).toContain("setQuery(e.target.value)");
    expect(gymWorkspace).toContain("if(requestId===memberSearchRequestIdRef.current) setLoadingMore(false)");
    expect(gymWorkspace).toContain("if(collection===\"members\"&&searchVersion!==memberSearchRequestIdRef.current) return");
  });

  it("recovers payment idempotency keys across browser restarts", () => {
    expect(paymentRequestRecoveryMigration).toContain("gym_payment_request_keys");
    expect(paymentRequestRecoveryMigration).toContain("gym_get_payment_request_key");
    expect(paymentRequestRecoveryMigration).toContain("gym_complete_payment_request");
    expect(paymentRequestRecoveryMigration).toContain("pg_advisory_xact_lock");
    expect(paymentRequestRecoveryMigration).toContain("NOT EXISTS");
    expect(api).toContain('supabase.rpc("gym_get_payment_request_key"');
    expect(api).toContain('supabase.rpc("gym_complete_payment_request"');
    expect(gymWorkspace).toContain('action: "get_payment_request_key"');
    expect(gymWorkspace).toContain('action: "complete_payment_request"');
    expect(gymWorkspace).not.toContain("sessionStorage");
  });

  it("keeps payment recovery available to the verified owner after subscription expiry", () => {
    expect(paymentRecoveryExpiryMigration).toContain("site.user_id = v_owner");
    expect(paymentRecoveryExpiryMigration).not.toContain("v_owner uuid := public.gym_assert_owner_access");
    expect(api).toContain("const isPaymentRecovery");
    expect(api).toContain("if (!isPaymentRecovery)");
    expect(paymentRequestRecoveryMigration).toContain("gym_payment_request_keys");
  });

  it("loads dashboard reminder metadata and time from one database bootstrap snapshot", () => {
    expect(bootstrapSnapshotMigration).toContain("'server_now', v_now");
    expect(bootstrapSnapshotMigration).toContain("AS latest_reminder_at");
    expect(bootstrapSnapshotMigration).toContain("gym_reminder_logs_membership_recorded_idx");
    expect(page).toContain("bootstrap.server_now");
    expect(page).not.toContain("gym_latest_reminder_metadata_readonly");
  });

  it("normalizes Indian national trunk prefixes before storing member phone numbers", () => {
    expect(phonePrefixMigration).toContain("pg_catalog.left(v_digits, 1) = '0'");
    expect(phonePrefixMigration).toContain("pg_catalog.left(v_digits, 3) = '910'");
    expect(phonePrefixMigration).toContain("gym_members_normalize_phone_before_write");
  });

  it("preserves purchased plan names and durations in member renewal history", () => {
    expect(membershipTermsSnapshotMigration).toContain("plan_name_snapshot");
    expect(membershipTermsSnapshotMigration).toContain("duration_months_snapshot");
    expect(membershipTermsSnapshotMigration).toContain("gym_memberships_set_terms_snapshot");
    expect(memberSummarySnapshotMigration).toContain("membership.plan_name_snapshot");
    expect(memberSummarySnapshotMigration).toContain("membership.duration_months_snapshot");
    expect(api).toContain("plan_name_snapshot,duration_months_snapshot");
    expect(gymWorkspace).toContain("item.plan_name_snapshot");
    expect(gymWorkspace).toContain("h.plan_name_snapshot");
  });

  it("uses immutable payment snapshots and site-scoped server-calculated periods", () => {
    expect(paymentTermsMigration).toContain("plan_name_snapshot");
    expect(paymentTermsMigration).toContain("duration_months_snapshot");
    expect(paymentTermsMigration).toContain("gym_preview_payment_period");
    expect(paymentTermsMigration).toContain("gym_record_payment_with_period");
    expect(paymentTermsMigration).toContain("gym_confirm_payment_with_period");
    expect(paymentTermsMigration).toContain("p_expected_amount_inr");
    expect(paymentTermsMigration).toContain("REVOKE ALL ON FUNCTION public.gym_preview_payment_period(uuid, uuid, uuid, date) FROM PUBLIC, anon, authenticated");
    expect(paymentTermsMigration).toContain("REVOKE ALL ON FUNCTION public.gym_record_payment_with_period(uuid, uuid, uuid, text, date, text, uuid, date, date) FROM PUBLIC, anon, authenticated");
    expect(paymentTermsMigration).toContain("REVOKE ALL ON FUNCTION public.gym_confirm_payment_with_period(uuid, date, date, date) FROM PUBLIC, anon, authenticated");
    expect(paymentTermsMigration).toContain("p_site_id uuid");
    expect(paymentTermsMigration).toContain("daterange");
    expect(paymentTermsMigration).toContain("REVOKE ALL ON FUNCTION public.gym_confirm_payment(uuid, date)");
    expect(api).toContain("p_payment_id:body.paymentId??null");
    expect(api).toContain("p_expected_amount_inr:body.expectedAmountInr");
    expect(api).toContain("p_site_id:siteId,p_payment_id:body.paymentId");
    expect(gymWorkspace).toContain("expectedAmountInr: currentPaymentPreview?.amount_inr ?? null");
    expect(gymWorkspace).toContain("expectedAmountInr: pending.amountInr");
    expect(gymWorkspace).toContain("payment.plan_name_snapshot");
  });

  it("returns manual reminder activity atomically from the owner-scoped RPC", () => {
    expect(atomicReminderMigration).toContain("RETURNS TABLE");
    expect(atomicReminderMigration).toContain("p_membership_id uuid");
    expect(atomicReminderMigration).toContain("p_idempotency_key uuid");
    expect(atomicReminderMigration).toContain("A confirmed future renewal means the member has already renewed.");
    expect(atomicReminderMigration).toContain("IF EXISTS (");
    expect(atomicReminderMigration).not.toContain("IF v_days < 0 AND EXISTS (");
    expect(atomicReminderMigration).toContain("RETURN QUERY");
    expect(api).toContain("const record=Array.isArray(data)?data[0]:data");
    expect(api).not.toContain('supabase.from("gym_reminder_logs")');
  });

  it("binds manual reminders to the exact membership and makes request retries idempotent", () => {
    expect(exactMembershipReminderMigration).toContain("gym_log_manual_reminder");
    expect(exactMembershipReminderMigration).toContain("p_membership_id uuid");
    expect(exactMembershipReminderMigration).toContain("p_idempotency_key uuid");
    expect(exactMembershipReminderMigration).toContain("gym_reminder_logs_idempotency_key_unique");
    expect(exactMembershipReminderMigration).toContain("v_effective_membership_id <> p_membership_id");
    expect(exactMembershipReminderMigration).toContain("v_member.whatsapp_consent IS NOT TRUE");
    expect(api).toContain('supabase.rpc("gym_log_manual_reminder"');
    expect(api).toContain("p_membership_id:body.membershipId");
    expect(api).toContain("p_idempotency_key:body.idempotencyKey");
    expect(api).toContain("The WhatsApp number changed. Save it first");
    expect(gymWorkspace).toContain("membershipId: membership.id");
    expect(gymWorkspace).toContain("idempotencyKey: requestKey");
    expect(gymWorkspace).toContain("latestReminderByMembership");
    expect(gymWorkspace).toContain("Show 10 more loaded reminders");
    expect(gymWorkspace).toContain("member_name??memberById.get(item.member_id)?.name");
    expect(gymWorkspace).toContain("!validWhatsappNumber || busy");
    expect(exactMembershipReminderMigration).toContain("DROP CONSTRAINT");
    expect(exactMembershipReminderMigration).toContain("DROP INDEX");
    expect(exactMembershipReminderMigration).toContain("gym_reminder_logs_idempotency_key_unique");
    expect(api).toContain("member_name: nameByMember.get(item.member_id) ?? null");
    expect(api).toContain("const phoneTerm = term.replace");
    expect(api).toContain("p_payment_id:body.paymentId");
    expect(api).toContain("typeof payment.cancelled_at!==\"string\"");
    expect(api).toContain("The WhatsApp number changed. Save it first");
    expect(gymWorkspace).toContain("paymentMemberOptions");
    expect(gymWorkspace).toContain('list="gym-payment-member-options"');
    expect(gymWorkspace).not.toContain("Choose member<select");
    expect(gymWorkspace).toContain("canonicalPublicOrigin + \"/gym/\"");
    expect(gymWorkspace).not.toContain("window.location.origin");
    expect(page).toContain("NEXT_PUBLIC_APP_URL");
    expect(page).toContain("process.env.APP_URL");
    expect(gymWorkspace).toContain("formatToParts(new Date(value))");
    expect(gymWorkspace).toContain("part.value.toUpperCase()");
    expect(siteTrialCountdown).toContain("formatToParts(date)");
    expect(siteTrialCountdown).toContain("part.value.toUpperCase()");
    expect(api).toContain("validCollectionItem");
    expect(gymWorkspace).toContain("controller.abort()");
    expect(gymWorkspace).toContain("latest.delete(member.id)");
    expect(gymWorkspace).toContain("reminderMessages[membership.id]");
    expect(gymWorkspace).toContain("disabled={readOnly}");
    expect(exactMembershipReminderMigration).toContain("Resolve an exact retry before checking current eligibility");

    expect(gymWorkspace).toContain("searchPaymentMembers");
    expect(gymWorkspace).toContain("Date unavailable");
    expect(gymWorkspace).toContain("refreshForBusinessDate");
    expect(gymWorkspace).toContain("Renewal reminders");
    expect(gymWorkspace).toContain("day{Math.abs(days)===1?\"\":\"s\"} overdue");

  });

  it("loads the latest owner-recorded reminder timestamp for every visible expiry membership", () => {
    const reminderMetadataMigration = readFileSync(new URL("../supabase/migrations/20261224102000_gym_latest_reminder_metadata_readonly.sql", import.meta.url), "utf8");
    expect(reminderMetadataMigration).toContain("gym_latest_reminder_metadata_readonly");
    expect(reminderMetadataMigration).toContain("pg_catalog.cardinality(p_membership_ids) NOT BETWEEN 1 AND 100");
    expect(reminderMetadataMigration).toContain("s.user_id = v_owner");
    expect(reminderMetadataMigration).toContain("logs.membership_id = ANY (p_membership_ids)");
    expect(reminderMetadataMigration).toContain("ORDER BY logs.membership_id, logs.recorded_at DESC, logs.id DESC");
    expect(bootstrapSnapshotMigration).toContain("AS latest_reminder_at");
    expect(page).toContain("toExpiryRecords(validExpiringRows)");
    expect(api).toContain('supabase.rpc("gym_latest_reminder_metadata_readonly"');
    expect(api).toContain("item.latest_reminder_at = latestByMembership.get(item.membership_id) ?? null");
    expect(gymWorkspace).toContain("membership.latest_reminder_at ?? latest?.recorded_at ?? null");
  });

  it("keeps dashboard state in sync without full-page reloads", () => {
    expect(gymPage).toContain("key={siteId}");
    expect(workspace).toContain("setSummary(initialSummary)");
    expect(workspace).toContain("const financialSummary = initialFinancialSummary");
    expect(workspace).toContain("setLoadedTabs([])");
    expect(workspace).toContain("router.refresh()");
    expect(workspace).not.toContain("window.location.reload()");
    expect(workspace).toContain('role="tab" aria-selected={tab===key}');
    expect(workspace).toContain("No matching members.");
    expect(workspace).toContain("Manually confirmed");
    expect(workspace).toContain("Marked sent by owner · ");
    expect(workspace).toContain("Send WhatsApp message");
    expect(workspace).toContain("Record sent");
    expect(workspace).toContain("This does not confirm WhatsApp delivery.");
    expect(workspace).not.toContain("Next reminder at 3 days");
    expect(originalReminderResendMigration).toContain("DO UPDATE SET recorded_at=pg_catalog.now()");
  });
});


const completeOverviewMigration = readFileSync(
  new URL("../supabase/migrations/20261223090540_gym_complete_expiry_and_financial_overviews.sql", import.meta.url),
  "utf8",
);

describe("complete Gym overview and expiry coverage", () => {
  it("selects each member's effective latest membership across all records", () => {
    expect(completeOverviewMigration).toContain("gym_membership_expiry_readonly");
    expect(completeOverviewMigration).toContain("SELECT DISTINCT ON (gm.member_id)");
    expect(completeOverviewMigration).toContain("p_status = 'expiring'");
    expect(completeOverviewMigration).toContain("p_status = 'expired'");
    expect(completeOverviewMigration).toContain("LIMIT p_limit OFFSET p_offset");
    const bootstrap = readFileSync(new URL("../supabase/migrations/20261223160344_gym_dashboard_bootstrap.sql", import.meta.url), "utf8");
    expect(bootstrap).toContain("gym_membership_expiry_readonly(p_site_id, 'expiring'");
    expect(bootstrap).toContain("gym_membership_expiry_readonly(p_site_id, 'expired'");
    expect(api).toContain('collection === "expiring" || collection === "expired"');
  });

  it("exposes month-to-date collections and outstanding pending amounts in the dashboard", () => {
    expect(monthlyFinancialMigration).toContain("paid_month_total_inr");
    expect(monthlyFinancialMigration).toContain("p.paid_at >= v_month_start AND p.paid_at < v_next_month_start");
    expect(monthlyFinancialMigration).toContain("pending_total_inr");
    expect(bootstrapSnapshotMigration).toContain("'financial'");
    expect(gymPage).toContain("paid_month_total_inr");
    expect(gymPage).toContain("pending_total_inr");
    expect(gymWorkspace).toContain("Collected this month");
    expect(gymWorkspace).toContain("Outstanding payments");
    expect(gymWorkspace).toContain("Unpaid records");
  });
  it("calculates lifetime payment totals in the database rather than from the latest 50 rows", () => {
    expect(completeOverviewMigration).toContain("gym_dashboard_financial_summary_readonly");
    expect(completeOverviewMigration).toContain("sum(p.amount_inr) FILTER (WHERE p.status = 'paid')");
    expect(gymPage).toContain('supabase.rpc("gym_dashboard_bootstrap"');
    const bootstrap = readFileSync(new URL("../supabase/migrations/20261223160344_gym_dashboard_bootstrap.sql", import.meta.url), "utf8");
    expect(bootstrap).toContain("gym_dashboard_financial_summary_readonly(p_site_id)");
    expect(gymWorkspace).toContain("financialSummary.paid_total_inr");
    expect(gymWorkspace).toContain("financialSummary.pending_count");
    expect(gymWorkspace).not.toContain("Paid total · latest 50");
  });

  it("paginates expiry lists without dropping members outside the first member page", () => {
    expect(gymWorkspace).toContain("loadMoreExpiryRecords");
    expect(gymWorkspace).toContain('collection + "&offset=" + current.length');
    expect(gymWorkspace).toContain("summary !== null && expiredMembers.length<summary.expired");
    expect(gymWorkspace).toContain("summary !== null && expiringMembers.length<summary.expiring_soon");
  });

  it("requires confirmed results for Gym mutations and public registration", () => {
    expect(gymWorkspace).toContain("result.ok !== true");
    expect(gymWorkspace).toContain('action: "get_payment_request_key"');
    expect(gymWorkspace).toContain('action: "complete_payment_request"');
    expect(gymWorkspace).toContain("crypto.subtle.digest");
    expect(api).toContain("The payment record could not be confirmed");
    expect(api).toContain("The membership activation could not be confirmed");
    expect(api).toContain("The reminder activity could not be confirmed");
    expect(joinApi).toContain('typeof outcome.ok!=="boolean"');
    expect(joinApi).toContain('typeof outcome.code!=="string"');
    expect(joinApi).toContain('Registration could not be confirmed.');
    expect(joinApi).toContain('REGISTRATION_LIMIT_REACHED');
    expect(joinApi).toContain('DAILY_REGISTRATION_LIMIT_REACHED');
    expect(joinApi).toContain("return json({ok:true,message:");
    expect(joinApi).toContain("},202)");
    expect(joinApi).toContain("If these details are eligible, the gym team can follow up.");
    expect(joinApi).toContain('outcome.code==="ALREADY_REGISTERED"||outcome.code==="REGISTERED"');
    expect(joinForm).toContain("result.ok !== true");
  });

  it("locks Gym changes during pending website deletion while preserving read-only records", () => {
    const deletionGuard = readFileSync(new URL("../supabase/migrations/20261223141620_gym_write_guard_site_deletion.sql", import.meta.url), "utf8");
    expect(deletionGuard).toContain("public.is_site_deletion_pending(s.id)");
    expect(deletionGuard).toContain("public.gym_owner_write_allowed(site_id)");
    expect(api).toContain("A website deletion request is pending");
    expect(gymPage).toContain("const readOnlyReason = deletionPending");
    expect(gymPage).toContain('? "deletion-pending"');
    expect(gymPage).toContain("?? null");
    expect(gymWorkspace).toContain("No active access");
    expect(gymWorkspace).toContain('readOnlyReason === "deletion-pending"');
    expect(gymWorkspace).toContain("Cancel deletion to manage reminders");
  });


  it("allows repeat owner-initiated reminders throughout the seven-day window without automated sending", () => {
    expect(manualReminderMigration).toContain("reminder_type IN ('7_day', '3_day', '1_day', 'expired', 'manual')");
    expect(exactMembershipReminderMigration).toContain("gym_log_manual_reminder");
    expect(exactMembershipReminderMigration).toContain("IF v_days > 7");
    expect(exactMembershipReminderMigration).toContain("v_member.whatsapp_consent IS NOT TRUE");
    expect(exactMembershipReminderMigration).toContain("ON CONFLICT (idempotency_key) WHERE idempotency_key IS NOT NULL");
    expect(exactMembershipReminderMigration).toContain("DROP CONSTRAINT");
    expect(exactMembershipReminderMigration).toContain("DROP INDEX");
    expect(exactMembershipReminderMigration).toContain("REVOKE ALL ON FUNCTION public.gym_log_reminder(uuid, text)");
    expect(gymWorkspace).toContain('days <= 7 ? "manual" : null');
    expect(gymWorkspace).toContain("Send WhatsApp message");
    expect(gymWorkspace).toContain("Record this only after you send the message in WhatsApp.");
    expect(api).toContain('supabase.rpc("gym_log_manual_reminder"');
  });

});

describe("Gym international phone and partial-load contracts", () => {
  it("requires an explicitly selected international country code for owner and member phone writes", () => {
    expect(api).toContain('const PHONE = /^\\+[1-9][0-9]{7,14}$/;');
    expect(api).not.toContain('digits.length === 10) return "+91"');
    expect(gymWorkspace).toContain("PHONE_COUNTRY_CODES");
    expect(gymWorkspace).toContain("profileCountryCode + profileDraft.whatsappNumber");
    expect(gymWorkspace).toContain("memberCountryCode + memberDraft.whatsappNumber");
    expect(gymWorkspace).toContain('name="whatsappCountryCode"');
  });

  it("keeps public member registration on the same explicit international-number contract", () => {
    expect(joinApi).toContain('const PHONE=/^\\+[1-9][0-9]{7,14}$/;');
    expect(joinApi).not.toContain('digits.length===10)return "+91"');
    expect(joinForm).toContain("countryCode+fields.whatsapp");
    expect(joinForm).toContain("WhatsApp country code");
  });

  it("loads dashboard collections independently and exposes a retry for failed collections", () => {
    expect(gymWorkspace).toContain("Promise.allSettled(jobs.map");
    expect(gymWorkspace).toContain("Available records are still shown");
    expect(gymWorkspace).toContain("Retry failed {tab} data");
    expect(gymWorkspace).toContain("GYM_COLLECTION_PAGE_SIZE");
    expect(gymWorkspace).toContain("GYM_REMINDER_PAGE_SIZE");
    expect(gymWorkspace).toContain("setLoadedTabs(current => current.filter(value => value !== tab))");
    expect(gymWorkspace).not.toContain("Promise.all([getCollection(\"members\"), getCollection(\"memberships\")])");
  });
});

describe("Gym WhatsApp consent and communication separation", () => {
  it("stores general and promotional consent separately from renewal reminder consent", () => {
    expect(whatsappCommunicationMigration).toContain("whatsapp_general_consent boolean NOT NULL DEFAULT false");
    expect(whatsappCommunicationMigration).toContain("whatsapp_marketing_consent boolean NOT NULL DEFAULT false");
    expect(whatsappCommunicationMigration.match(/DO \$consent\$/g)).toHaveLength(2);
    expect(whatsappCommunicationMigration.match(/\$consent\$;/g)).toHaveLength(2);
    expect(whatsappCommunicationMigration).toContain("NOT whatsapp_marketing_consent OR whatsapp_general_consent");
    expect(gymWorkspace).toContain("whatsappGeneralConsent");
    expect(gymWorkspace).toContain("whatsappMarketingConsent");
    expect(gymWorkspace).toContain('disabled={!member.whatsapp_general_consent}');
    expect(gymWorkspace).toContain('marketing.disabled=!event.currentTarget.checked');
    expect(api).toContain("whatsapp_general_consent:body.whatsappGeneralConsent");
    expect(api).toContain("whatsapp_marketing_consent:body.whatsappMarketingConsent");
  });

  it("requires general consent for general click-to-chat and separate promotional consent for offers", () => {
    expect(gymWorkspace).toContain("getWhatsAppActionState(member.whatsapp_general_consent===true,member.whatsapp_number)");
    expect(api).toContain("if(!member.whatsapp_general_consent)");
    expect(api).toContain('["membership_offer","custom"].includes(String(body.messageType))&&!member.whatsapp_marketing_consent');
    expect(gymWorkspace).toContain("Membership offer (promotional)");
    expect(getWhatsAppActionState(false, "+919876543210")).toEqual({ enabled: false, reason: "consent-required" });
    expect(getWhatsAppActionState(true, "not-a-phone-number")).toEqual({ enabled: false, reason: "invalid-number" });
    expect(getWhatsAppActionState(true, "+919876543210")).toEqual({ enabled: true, reason: null });
    expect(buildWhatsAppHref("+919876543210", "Hello")).toContain("https://wa.me/919876543210?text=");
  });

  it("limits renewal templates to seven days and keeps their history in the renewal reminder log", () => {
    expect(gymWorkspace).toContain("daysLeft<=7&&member.whatsapp_consent");
    expect(api).not.toContain('body.messageType==="renewal_reminder"');
    expect(api).toContain('supabase.rpc("gym_log_manual_reminder"');
    expect(gymWorkspace).toContain('if (selectedType === "renewal_reminder")');
    expect(gymWorkspace).toContain("await logReminder(member, membership)");
  });

  it("records general communication only after explicit owner confirmation and never claims delivery", () => {
    expect(gymWorkspace).toContain("Record only after you send the message.");
    expect(gymWorkspace).toContain("WhatsApp delivery is not verified");
    expect(gymWorkspace).toContain('action: "log_communication"');
    expect(api).toContain('body.action==="log_communication"');
    expect(whatsappCommunicationMigration).toContain("CREATE TABLE IF NOT EXISTS public.gym_communication_logs");
    expect(whatsappCommunicationMigration).not.toContain("'renewal_reminder'");
    expect(whatsappCommunicationMigration).toContain("ENABLE ROW LEVEL SECURITY");
    expect(whatsappCommunicationMigration).toContain("gym_communication_logs_owner_select");
    expect(whatsappCommunicationMigration).toContain("gym_communication_logs_owner_insert");
    expect(whatsappCommunicationMigration).toContain("public.gym_owner_write_allowed(gym_communication_logs.site_id)");
  });

  it("keeps communication history separate and paginated from reminder history", () => {
    expect(api).toContain('"communications"');
    expect(api).toContain('communications:"gym_communication_logs"');
    expect(gymWorkspace).toContain('collection: "communications"');
    expect(gymWorkspace).toContain('loadMoreRecords("communications")');
    expect(gymWorkspace).toContain("Recent general WhatsApp communication");
    expect(gymWorkspace).toContain("Recent reminder activity");
  });
});
describe("Gym payment acknowledgement", () => {
  it("downloads readable newline-separated text only for confirmed payments", () => {
    expect(gymWorkspace).toContain('lines.join("\\n")');
    expect(gymWorkspace).toContain('payment.status !== "paid" || !payment.paid_at');
    expect(gymWorkspace).toContain('payment.status==="paid"?<button className="gym-button gym-button--soft"');
    expect(gymWorkspace).toContain('payment.status==="pending"?<><button className="gym-button gym-button--primary"');
    expect(gymWorkspace).toContain("Cancelled record");
  });
});

describe("Gym dashboard overview consistency", () => {
  it("shows accurate daily metrics and routes each primary action to its matching workflow", () => {
    expect(gymWorkspace).toContain("Your gym, at a glance.");
    expect(gymWorkspace).toContain("summary.active_members");
    expect(gymWorkspace).toContain("summary.expiring_soon + summary.expired");
    expect(gymWorkspace).toContain("financialSummary.pending_total_inr");
    expect(gymWorkspace).toContain("Add a member");
    expect(gymWorkspace).toContain("Record a payment");
    expect(gymWorkspace).toContain("Review renewals");
    expect(gymWorkspace).toContain('disabled={!profile||readOnly}');
    expect(gymWorkspace).toContain('setTab("payments")');
    expect(gymWorkspace).toContain('setTab("expiring")');
  });

  it("keeps the new overview readable across themes, keyboard navigation and narrow screens", () => {
    expect(gymWorkspaceStyles).toContain(".gym-dashboard-welcome");
    expect(gymWorkspaceStyles).toContain(':root[data-theme="light"] .gym-shell .gym-dashboard-welcome');
    expect(gymWorkspaceStyles).toContain(".gym-dashboard-action:focus-visible");
    expect(gymWorkspaceStyles).toContain("@media(max-width:900px)");
    expect(gymWorkspaceStyles).toContain("@media(max-width:680px)");
    expect(gymWorkspaceStyles).toContain("@media(max-width:420px)");
    expect(gymWorkspaceStyles).toContain("prefers-reduced-motion:reduce");
  });
});
