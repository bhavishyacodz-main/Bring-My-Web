import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const api = readFileSync(new URL("../src/app/api/gym/[siteId]/route.ts", import.meta.url), "utf8");
const workspace = readFileSync(new URL("../src/features/gym/gym-workspace.tsx", import.meta.url), "utf8");
const publicJoinRoute = readFileSync(new URL("../src/app/api/gym/[siteId]/join/route.ts", import.meta.url), "utf8");
const publicJoinForm = readFileSync(new URL("../src/features/gym/gym-join-form.tsx", import.meta.url), "utf8");
const publicRegistrationMigration = readFileSync(new URL("../supabase/migrations/20261225186000_gym_public_optional_registration_fields.sql", import.meta.url), "utf8");

describe("Gym Manager server-side search and registration contracts", () => {
  it("scopes member search to the authenticated owner and gym site", () => {
    expect(api).toContain('if (collection==="members")');
    expect(api).toContain('.eq("site_id",siteId).eq("owner_id",auth.user.id)');
    expect(api).toContain('query=query.or(filters.join(","))');
    expect(workspace).toContain('?collection=members&offset=0&limit=');
    expect(workspace).toContain("searchAllMembers(query)");
  });

  it("applies payment text and structured filters before database pagination", () => {
    expect(api).toContain('if (url.searchParams.has("q"))');
    expect(api).toContain('query=query.or(filters.join(","))');
    expect(api).toContain('query=query.eq("status",status)');
    expect(api).toContain('query=query.eq("payment_method",method)');
    expect(api).toContain('query=query.eq("member_id",memberId)');
    expect(api).toContain(".range(offset,offset+limit-1)");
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
    expect(publicRegistrationMigration).toContain("public.is_site_publication_entitled(site.id)");
    expect(publicRegistrationMigration).toContain("'REGISTRATION_LIMIT_REACHED'");
    expect(publicRegistrationMigration).toContain("ON CONFLICT (site_id, whatsapp_number) DO NOTHING");
  });
});
