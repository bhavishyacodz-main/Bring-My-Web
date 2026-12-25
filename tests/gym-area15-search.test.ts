import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const api = readFileSync(new URL("../src/app/api/gym/[siteId]/route.ts", import.meta.url), "utf8");
const workspace = readFileSync(new URL("../src/features/gym/gym-workspace.tsx", import.meta.url), "utf8");
const publicJoinRoute = readFileSync(new URL("../src/app/api/gym/[siteId]/join/route.ts", import.meta.url), "utf8");
const publicJoinForm = readFileSync(new URL("../src/features/gym/gym-join-form.tsx", import.meta.url), "utf8");
const publicRegistrationMigration = readFileSync(new URL("../supabase/migrations/20261225186000_gym_public_optional_registration_fields.sql", import.meta.url), "utf8");
const pendingPaymentMigration = readFileSync(new URL("../supabase/migrations/20261225181000_gym_pending_payment_preview_amount_guard.sql", import.meta.url), "utf8");
const paymentSearchMigration = readFileSync(new URL("../supabase/migrations/20261225185000_gym_payment_search_ids.sql", import.meta.url), "utf8");
const memberUpdateMigration = readFileSync(new URL("../supabase/migrations/20261225185500_gym_optional_member_contact_fields.sql", import.meta.url), "utf8");
const packageJson = readFileSync(new URL("../package.json", import.meta.url), "utf8");

describe("Gym Manager server-side search and registration contracts", () => {
  it("scopes member search to the authenticated owner and gym site", () => {
    expect(api).toContain('if (collection==="members")');
    expect(api).toContain('.eq("site_id",siteId).eq("owner_id",auth.user.id)');
    expect(api).toContain('query=query.or(filters.join(","))');
    expect(workspace).toContain('?collection=members&offset=0&limit=');
    expect(workspace).toContain("searchAllMembers(query)");
  });

  it("applies payment text and structured filters before database pagination", () => {
    expect(api).toContain('if (collection==="payments" && url.searchParams.has("q"))');
    expect(api).toContain('supabase.rpc("gym_payment_search_ids"');
    expect(api).toContain("p_query:term,p_offset:offset,p_limit:limit");
    expect(api).toContain('query=query.eq("status",status)');
    expect(api).toContain('query=query.eq("payment_method",method)');
    expect(api).toContain('query=query.eq("member_id",memberId)');
    expect(api).toContain(".range(pageOffset,pageOffset+limit-1)");
    expect(workspace).toContain("paymentQueryString(0)");
    expect(workspace).toContain("paymentQueryString(offsets.payments)");
    expect(workspace).toContain("paymentSearchRequestIdRef.current");
  });

  it("filters payment history using the timestamp matching each payment state", () => {
    expect(api).toContain('ranges("paid_at")');
    expect(api).toContain('ranges("cancelled_at")');
    expect(api).toContain('ranges("created_at")');
  });

  it("debounces member and payment search and cancels stale payment requests", () => {
    expect(workspace).toContain("}, 300)");
    expect(workspace).toContain("}, 250)");
    expect(workspace).toContain("paymentSearchAbortRef.current?.abort()");
    expect(workspace).toContain("requestId !== paymentSearchRequestIdRef.current");
  });

  it("allows optional email and location for owner-entered members without weakening phone or consent validation", () => {
    expect(api).toContain('const email=typeof body.email==="string"?body.email.trim().toLowerCase():""');
    expect(api).toContain('const location=typeof body.location==="string"?body.location.trim():""');
    expect(api).toContain('!(email===""||(validText(email,3,254)');
    expect(api).toContain('!(location===""||validText(location,2,160))');
    expect(workspace).toContain("Email (optional)");
    expect(workspace).toContain("Location (optional)");
    expect(api).toContain('(body.whatsappMarketingConsent&&!body.whatsappGeneralConsent)');
  });

  it("prints the real QR and pauses the registration entry point when access expires", () => {
    expect(workspace).toContain('value={joinUrl}');
    expect(workspace).toContain("function printRegistrationPoster()");
    expect(workspace).toContain('"+svg.outerHTML+"');
    expect(workspace).toContain('profile&&joinUrl&&!readOnly');
    expect(workspace).toContain("Registration paused");
  });

  it("allows public registration without collecting email or location", () => {
    expect(publicJoinRoute).toContain('const email=typeof body.email==="string"?body.email.trim().toLowerCase():""');
    expect(publicJoinRoute).toContain('const location=typeof body.location==="string"?body.location.trim():""');
    expect(publicJoinRoute).toContain("p_email:email,p_location:location");
    expect(publicJoinForm).toContain("Email (optional)");
    expect(publicJoinForm).toContain("Location (optional)");
    expect(publicRegistrationMigration).toContain("v_email <> ''");
    expect(publicRegistrationMigration).toContain("v_location <> ''");
    expect(publicRegistrationMigration).toContain("v_phone !~ '^[+]91[6-9][0-9]{9}
    expect(publicRegistrationMigration).toContain("public.is_site_publication_entitled(site.id)");
    expect(publicRegistrationMigration).toContain("'REGISTRATION_LIMIT_REACHED'");
    expect(publicRegistrationMigration).toContain("ON CONFLICT (site_id, whatsapp_number) DO NOTHING");
  });

  it("keeps dashboard recent payments independent from payment-history filters", () => {
    expect(workspace).toContain("recentPayments.map(payment");
    expect(workspace).toContain("function refreshRecentPayments()");
    expect(workspace).toContain("void refreshRecentPayments()");
    expect(workspace).toContain("payment.cancelled_at??payment.created_at");
  });

  it("loads renewal history by member instead of paging one global history list", () => {
    expect(api).toContain('if (collection==="memberships" && url.searchParams.has("memberId"))');
    expect(workspace).toContain("function loadMemberHistory(memberId: string)");
    expect(workspace).toContain("function loadMoreMemberHistory(memberId: string)");
    expect(workspace).toContain("collection=memberships&memberId=");
  });

  it("keeps payment creation protected by preview snapshots and database idempotency", () => {
    expect(pendingPaymentMigration).toContain("pg_catalog.pg_advisory_xact_lock");
    expect(pendingPaymentMigration).toContain("p_expected_amount_inr integer");
    expect(pendingPaymentMigration).toContain("p_expected_starts_on date");
    expect(pendingPaymentMigration).toContain("p_expected_expires_on date");
    expect(pendingPaymentMigration).toContain("p_expected_duration_months integer");
    expect(pendingPaymentMigration).toContain("v_end := ((v_start + pg_catalog.make_interval(months => v_months))::date - 1);");
    expect(memberUpdateMigration).toContain("A changed WhatsApp number requires fresh consent");
    expect(memberUpdateMigration).toContain("p_whatsapp_number !~ '^[+]91[6-9][0-9]{9}
    expect(packageJson).toContain("test-gym-member-update-postgres.mjs");
    expect(packageJson).toContain("test-gym-pending-payment-postgres.mjs");
  });

  it("uses one authoritative search and event-date contract for payment lists and totals", () => {
    expect(api).toContain('supabase.rpc("gym_payment_search_ids"');
    expect(api).toContain("p_query:term,p_offset:offset,p_limit:limit");
    expect(api).toContain("p_query:paymentSearchTerm");
    expect(paymentSearchMigration).toContain("p_offset integer DEFAULT 0");
    expect(paymentSearchMigration).toContain("LIMIT p_limit OFFSET p_offset");
    expect(paymentSearchMigration).toContain("member.whatsapp_number");
    expect(paymentSearchMigration).toContain("member.email");
    expect(paymentSearchMigration).toContain("payment.payment_method");
    expect(paymentSearchMigration).toContain("payment.status");
    expect(paymentSearchMigration).toContain("payment.amount_inr::text");
    expect(paymentSearchMigration).toContain("payment.paid_at");
    expect(paymentSearchMigration).toContain("payment.cancelled_at");
    expect(paymentSearchMigration).toContain("payment.created_at");
    expect(workspace).toContain("paymentMemberNameFilter");
    expect(workspace).toContain('params.set("memberName", paymentMemberNameFilter.trim())');
    expect(packageJson).toContain("test-gym-payment-search-postgres.mjs");
  });
});
");
    expect(memberUpdateMigration).toContain("v_email <> ''");
    expect(packageJson).toContain("test-gym-member-update-postgres.mjs");
    expect(packageJson).toContain("test-gym-pending-payment-postgres.mjs");
  });

  it("uses one authoritative search and event-date contract for payment lists and totals", () => {
    expect(api).toContain('supabase.rpc("gym_payment_search_ids"');
    expect(api).toContain("p_query:term,p_offset:offset,p_limit:limit");
    expect(api).toContain("p_query:paymentSearchTerm");
    expect(paymentSearchMigration).toContain("p_offset integer DEFAULT 0");
    expect(paymentSearchMigration).toContain("LIMIT p_limit OFFSET p_offset");
    expect(paymentSearchMigration).toContain("member.whatsapp_number");
    expect(paymentSearchMigration).toContain("member.email");
    expect(paymentSearchMigration).toContain("payment.payment_method");
    expect(paymentSearchMigration).toContain("payment.status");
    expect(paymentSearchMigration).toContain("payment.amount_inr::text");
    expect(paymentSearchMigration).toContain("payment.paid_at");
    expect(paymentSearchMigration).toContain("payment.cancelled_at");
    expect(paymentSearchMigration).toContain("payment.created_at");
    expect(workspace).toContain("paymentMemberNameFilter");
    expect(workspace).toContain('params.set("memberName", paymentMemberNameFilter.trim())');
    expect(packageJson).toContain("test-gym-payment-search-postgres.mjs");
  });
});
");
    expect(publicRegistrationMigration).toContain("public.is_site_publication_entitled(site.id)");
    expect(publicRegistrationMigration).toContain("'REGISTRATION_LIMIT_REACHED'");
    expect(publicRegistrationMigration).toContain("ON CONFLICT (site_id, whatsapp_number) DO NOTHING");
  });

  it("keeps dashboard recent payments independent from payment-history filters", () => {
    expect(workspace).toContain("recentPayments.map(payment");
    expect(workspace).toContain("function refreshRecentPayments()");
    expect(workspace).toContain("void refreshRecentPayments()");
    expect(workspace).toContain("payment.cancelled_at??payment.created_at");
  });

  it("loads renewal history by member instead of paging one global history list", () => {
    expect(api).toContain('if (collection==="memberships" && url.searchParams.has("memberId"))');
    expect(workspace).toContain("function loadMemberHistory(memberId: string)");
    expect(workspace).toContain("function loadMoreMemberHistory(memberId: string)");
    expect(workspace).toContain("collection=memberships&memberId=");
  });

  it("keeps payment creation protected by preview snapshots and database idempotency", () => {
    expect(pendingPaymentMigration).toContain("pg_catalog.pg_advisory_xact_lock");
    expect(pendingPaymentMigration).toContain("p_expected_amount_inr integer");
    expect(pendingPaymentMigration).toContain("p_expected_starts_on date");
    expect(pendingPaymentMigration).toContain("p_expected_expires_on date");
    expect(pendingPaymentMigration).toContain("p_expected_duration_months integer");
    expect(pendingPaymentMigration).toContain("v_end := ((v_start + pg_catalog.make_interval(months => v_months))::date - 1);");
    expect(memberUpdateMigration).toContain("A changed WhatsApp number requires fresh consent");
    expect(memberUpdateMigration).toContain("p_whatsapp_number !~ '^[+]91[6-9][0-9]{9}
    expect(packageJson).toContain("test-gym-member-update-postgres.mjs");
    expect(packageJson).toContain("test-gym-pending-payment-postgres.mjs");
  });

  it("uses one authoritative search and event-date contract for payment lists and totals", () => {
    expect(api).toContain('supabase.rpc("gym_payment_search_ids"');
    expect(api).toContain("p_query:term,p_offset:offset,p_limit:limit");
    expect(api).toContain("p_query:paymentSearchTerm");
    expect(paymentSearchMigration).toContain("p_offset integer DEFAULT 0");
    expect(paymentSearchMigration).toContain("LIMIT p_limit OFFSET p_offset");
    expect(paymentSearchMigration).toContain("member.whatsapp_number");
    expect(paymentSearchMigration).toContain("member.email");
    expect(paymentSearchMigration).toContain("payment.payment_method");
    expect(paymentSearchMigration).toContain("payment.status");
    expect(paymentSearchMigration).toContain("payment.amount_inr::text");
    expect(paymentSearchMigration).toContain("payment.paid_at");
    expect(paymentSearchMigration).toContain("payment.cancelled_at");
    expect(paymentSearchMigration).toContain("payment.created_at");
    expect(workspace).toContain("paymentMemberNameFilter");
    expect(workspace).toContain('params.set("memberName", paymentMemberNameFilter.trim())');
    expect(packageJson).toContain("test-gym-payment-search-postgres.mjs");
  });
});
");
    expect(memberUpdateMigration).toContain("v_email <> ''");
    expect(packageJson).toContain("test-gym-member-update-postgres.mjs");
    expect(packageJson).toContain("test-gym-pending-payment-postgres.mjs");
  });

  it("uses one authoritative search and event-date contract for payment lists and totals", () => {
    expect(api).toContain('supabase.rpc("gym_payment_search_ids"');
    expect(api).toContain("p_query:term,p_offset:offset,p_limit:limit");
    expect(api).toContain("p_query:paymentSearchTerm");
    expect(paymentSearchMigration).toContain("p_offset integer DEFAULT 0");
    expect(paymentSearchMigration).toContain("LIMIT p_limit OFFSET p_offset");
    expect(paymentSearchMigration).toContain("member.whatsapp_number");
    expect(paymentSearchMigration).toContain("member.email");
    expect(paymentSearchMigration).toContain("payment.payment_method");
    expect(paymentSearchMigration).toContain("payment.status");
    expect(paymentSearchMigration).toContain("payment.amount_inr::text");
    expect(paymentSearchMigration).toContain("payment.paid_at");
    expect(paymentSearchMigration).toContain("payment.cancelled_at");
    expect(paymentSearchMigration).toContain("payment.created_at");
    expect(workspace).toContain("paymentMemberNameFilter");
    expect(workspace).toContain('params.set("memberName", paymentMemberNameFilter.trim())');
    expect(packageJson).toContain("test-gym-payment-search-postgres.mjs");
  });
});
