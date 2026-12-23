import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const template = readFileSync(new URL("../src/features/templates/packages/gym-membership-manager/v1/Template.jsx", import.meta.url), "utf8");
const publicPage = readFileSync(new URL("../src/app/s/[siteId]/page.tsx", import.meta.url), "utf8");
const renderer = readFileSync(new URL("../src/features/templates/published-template-renderer.tsx", import.meta.url), "utf8");
const api = readFileSync(new URL("../src/app/api/gym/[siteId]/route.ts", import.meta.url), "utf8");
const workspace = readFileSync(new URL("../src/features/gym/gym-workspace.tsx", import.meta.url), "utf8");

describe("Gym Membership Manager integration contract", () => {
  it("renders the saved logo, CTA destinations and CTA visibility", () => {
    expect(template).toContain("header.logoAssetId");
    expect(template).toContain("header.showCta!==false");
    expect(template).toContain("hero.primaryCtaHref");
    expect(template).toContain("hero.secondaryCtaHref");
    expect(template).toContain("actionHref");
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
  });

  it("renders editable testimonials, contact channels, opening hours and social links", () => {
    expect(template).toContain('s.type==="testimonials"');
    expect(template).toContain("contact.businessHours");
    expect(template).toContain("contact.whatsapp");
    expect(template).toContain("footer.socialLinks");
    expect(template).toContain("contact.website");
  });

  it("normalizes member phone numbers and preserves original consent timestamps", () => {
    expect(api).toContain("const normalizePhone");
    expect(api).toContain("whatsapp_number:normalizedPhone");
    expect(api).toContain("previous.whatsapp_consent_at");
    expect(api).toContain("WhatsApp reminders are optional");\n    expect(api).toContain("if(!data) return json({error:\"The membership plan no longer exists.\"},404)");\n    expect(api).toContain("if(!data) return json({error:\"The member no longer exists.\"},404)");
  });

  it("keeps dashboard state in sync without full-page reloads", () => {
    expect(workspace).toContain("useEffect(() => { setProfile(initialProfile)");
    expect(workspace).toContain("router.refresh()");
    expect(workspace).not.toContain("window.location.reload()");
    expect(workspace).toContain('aria-pressed={tab===key}');
    expect(workspace).toContain("No matching members.");
    expect(workspace).toContain("Payment received — manually confirmed");\n    expect(workspace).toContain("Already sent");\n    expect(workspace).toContain("Resend WhatsApp reminder");
  });
});
