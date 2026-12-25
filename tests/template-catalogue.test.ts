import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { listPublishedTemplates, listTemplatePackages } from "@/features/templates/template-registry";
import { filterCustomerTemplates, toCustomerTemplateSummary } from "@/features/templates/customer-catalogue";

describe("customer-facing published template catalogue", () => {
  it("publishes the three approved launch templates", () => {
    const packages = listTemplatePackages();
    expect(packages.map((item) => item.manifest.publicationStatus)).toEqual(["published", "published", "unpublished", "published"]);
    expect(listPublishedTemplates().map((item) => item.manifest.slug)).toEqual(["bio-studio", "skillbridge-education", "gym-membership-manager"]);
    expect(filterCustomerTemplates(packages).map((item) => item.slug)).toEqual(["bio-studio", "skillbridge-education", "gym-membership-manager"]);
  });

  it("projects only safe public catalogue metadata", () => {
    const packages = listPublishedTemplates();
    expect(packages).toHaveLength(3);
    const summaries = listPublishedTemplates().map(toCustomerTemplateSummary);
    expect(summaries[0]).toMatchObject({ id: "tpl_biostudio_v1", slug: "bio-studio", version: "1.1.1", category: "business", editorMode: "easy" });
    expect(summaries[1]).toMatchObject({ id: "tpl_skillbridge_education_v1", slug: "skillbridge-education", version: "1.1.1", category: "education", editorMode: "easy" });
    expect(summaries[2]).toMatchObject({ id: "tpl_gym_membership_manager_v1", slug: "gym-membership-manager", version: "1.0.2", category: "business", editorMode: "easy" });
    for (const summary of summaries) {
      expect(summary).not.toHaveProperty("source");
      expect(summary).not.toHaveProperty("schema");
      expect(summary).not.toHaveProperty("defaultDocument");
    }
  });

  it("filters the approved catalogue by category and searchable text", () => {
    const packages = listPublishedTemplates();
    expect(filterCustomerTemplates(packages, { category: "education" }).map((item) => item.slug)).toEqual(["skillbridge-education"]);
    expect(filterCustomerTemplates(packages, { category: "business" }).map((item) => item.slug)).toEqual(["bio-studio", "gym-membership-manager"]);
    expect(filterCustomerTemplates(packages, { query: "jewellery" }).map((item) => item.slug)).toEqual(["bio-studio"]);
    expect(filterCustomerTemplates(packages, { query: "coaching", category: "education" }).map((item) => item.slug)).toEqual(["skillbridge-education"]);
    expect(filterCustomerTemplates(packages, { query: "rental" })).toEqual([]);
    expect(filterCustomerTemplates(packages, { query: "does not exist" })).toEqual([]);
  });

  it("shows account-specific trial status and reopens existing websites", () => {
    const source = readFileSync("src/app/templates/page.tsx", "utf8");
    expect(source).toContain("Preview");
    // The gallery now renders the shared creation form; its button label is
    // owned by CreateSiteForm rather than duplicated in this server page.
    expect(source).toContain("<CreateSiteDialog");
    expect(source).toContain("24-hour trial available on first publication");
    expect(source).toContain("Free trial active");
    expect(source).toContain("Trial already used");
    expect(source).toContain("Paid plan active");
    expect(source).toContain("Open existing website");
    expect(source).toContain("listTemplateTrialRedemptions");
    expect(source).toContain("listTemplateFirstPublications");
    expect(source).toContain("Website already created");
    expect(source).toContain("Trial availability temporarily unavailable");
  });

  it("fails closed for an unapproved package projection", () => {
    const original = listTemplatePackages()[0];
    const unpublished = { ...original, manifest: { ...original.manifest, publicationStatus: "unpublished" as const } };
    expect(toCustomerTemplateSummary(unpublished)).toBeNull();
    expect(filterCustomerTemplates([unpublished])).toEqual([]);
  });
});
