import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import GymMembershipTemplate from "@/features/templates/packages/gym-membership-manager/v1/Template.jsx";
import { getTemplatePackage } from "@/features/templates/template-registry";

describe("Gym Membership Manager public membership plans", () => {
  it("renders the active prices configured in the owner workspace", () => {
    const template = getTemplatePackage("gym-membership-manager")!;
    const html = renderToStaticMarkup(
      <GymMembershipTemplate
        document={template.defaultDocument}
        assetUrls={{}}
        preview={false}
        membershipPlans={[
          { id: "custom-monthly", name: "Student plan", duration_months: 1, price_inr: 899 },
          { id: "custom-half-year", name: "Six month plan", duration_months: 6, price_inr: 4200 },
        ]}
      />
    );

    expect(html).toContain("Student plan");
    expect(html).toContain("₹899");
    expect(html).toContain("Six month plan");
    expect(html).toContain("₹4,200");
    expect(html).not.toContain("₹1,500");
    expect(html).not.toContain("₹14,000");
  });

  it("does not show stale starter prices when the owner has no active plans", () => {
    const template = getTemplatePackage("gym-membership-manager")!;
    const html = renderToStaticMarkup(
      <GymMembershipTemplate document={template.defaultDocument} assetUrls={{}} preview={false} membershipPlans={[]} />
    );

    expect(html).toContain("No active membership plans are available");
    expect(html).not.toContain("₹1,500");
  });

  it("keeps the public plan RPC limited to active, published gym plans", () => {
    const sql = readFileSync(
      new URL("../supabase/migrations/20261222211356_gym_public_membership_plans.sql", import.meta.url),
      "utf8"
    );
    expect(sql).toContain("gym_get_public_membership_plans");
    expect(sql).toContain("publication.publication_version = site.published_version");
    expect(sql).toContain("plan.is_active");
    expect(sql).toContain("entitlement.expires_at > pg_catalog.now()");
    expect(sql).toContain("SET search_path = ''");
    expect(sql).toContain("GRANT EXECUTE");
    expect(sql).not.toContain("gym_members ");
    expect(sql).not.toContain("gym_payments ");
  });
});
