import { instant } from "@/features/templates/instant/model";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { listPublishedTemplates, listTemplatePackages } from "@/features/templates/template-registry";
import { filterCustomerTemplates, toCustomerTemplateSummary } from "@/features/templates/customer-catalogue";
import { getTemplateGallerySiteLifecycle, getTemplateGallerySiteLifecycleLabel } from "@/features/templates/template-gallery-state";

describe("customer-facing published template catalogue", () => {
  it("registers six instant templates alongside the published legacy packages", () => {
    const packages = listTemplatePackages();
    expect(packages.map((item) => item.manifest.publicationStatus)).toEqual([...Array(6).fill("published"),"published", "published", "unpublished", "published"]);
    expect(listPublishedTemplates().map((item) => item.manifest.slug)).toEqual([...instant.map(d=>d.slug),"bio-studio", "skillbridge-education", "gym-membership-manager"]);
    expect(filterCustomerTemplates(packages).map((item) => item.slug)).toEqual([...instant.map(d=>d.slug),"bio-studio", "skillbridge-education", "gym-membership-manager"]);
  });

  it("projects only safe public catalogue metadata", () => {
    const packages = listPublishedTemplates();
    expect(packages).toHaveLength(9);
    const summaries = listPublishedTemplates().map(toCustomerTemplateSummary);
    expect(summaries[6]).toMatchObject({ id: "tpl_biostudio_v1", slug: "bio-studio", version: "1.1.1", category: "business", editorMode: "easy" });
    expect(summaries[7]).toMatchObject({ id: "tpl_skillbridge_education_v1", slug: "skillbridge-education", version: "1.1.1", category: "education", editorMode: "easy" });
    expect(summaries[8]).toMatchObject({ id: "tpl_gym_membership_manager_v1", slug: "gym-membership-manager", version: "1.0.2", category: "business", editorMode: "easy" });
    for (const summary of summaries) {
      expect(summary).not.toHaveProperty("source");
      expect(summary).not.toHaveProperty("schema");
      expect(summary).not.toHaveProperty("defaultDocument");
    }
  });

  it("filters the approved catalogue by category and searchable text", () => {
    const packages = listPublishedTemplates();
    expect(filterCustomerTemplates(packages, { category: "education" }).map((item) => item.slug)).toEqual(["skillbridge-education"]);
    expect(filterCustomerTemplates(packages, { category: "business" }).map((item) => item.slug)).toEqual([...instant.map(d=>d.slug),"bio-studio", "gym-membership-manager"]);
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
    expect(source).toContain("24-hour trial may be available on first publication");
    expect(source).toContain("Free trial active");
    expect(source).toContain("Trial already used");
    expect(source).toContain("Paid plan active");
    expect(source).toContain("Existing websites using this template");
    expect(source).toContain("listTemplateTrialRedemptions");
    expect(source).toContain("listTemplateFirstPublications");
    expect(source).toContain("existingSites = sites?.filter");
    expect(source).toContain("Promise.allSettled");
    expect(source).toContain("sites === null");
    expect(source).toContain("Refresh website status");
    expect(source).toContain("Refresh trial eligibility");
    expect(source).toContain("Trial unavailable after first publication");
    expect(source).toContain("24-hour trial expired");
    expect(source).toContain("expiredTrial");
    expect(source).toContain("One-time purchase · no automatic renewal.");
    expect(source).toContain("2 · Edit free");
    expect(source).not.toContain("Free to customize ·");
    expect(source).toContain("template.useCases[0]");
    expect(source).not.toContain("approved content package");
    expect(source).toContain("Trial availability temporarily unavailable");
    expect(source).not.toContain("sites.find((site) => site.templateId");
    expect(source).not.toContain("Website not created yet");
  });

  it("fails closed for an unapproved package projection", () => {
    const original = listTemplatePackages()[0];
    const unpublished = { ...original, manifest: { ...original.manifest, publicationStatus: "unpublished" as const } };
    expect(toCustomerTemplateSummary(unpublished)).toBeNull();
    expect(filterCustomerTemplates([unpublished])).toEqual([]);
  });
});

describe("template gallery website lifecycle", () => {
  it("prioritizes pending deletion", () => {
    const site = { status: "published", deletion: { requestedAt: "2026-12-25T00:00:00Z", graceUntil: "2027-01-01T00:00:00Z" } };
    expect(getTemplateGallerySiteLifecycle(site)).toBe("deletion-pending");
    expect(getTemplateGallerySiteLifecycleLabel(site)).toBe("Deletion requested");
  });
  it.each([
    ["published", "published", "Published website"],
    ["draft", "draft", "Private draft"],
    ["expired", "expired", "Publishing expired"],
    ["unknown", "unknown", "Website status unavailable"],
  ])("labels %s website state", (status, lifecycle, label) => {
    const site = { status, deletion: undefined };
    expect(getTemplateGallerySiteLifecycle(site)).toBe(lifecycle);
    expect(getTemplateGallerySiteLifecycleLabel(site)).toBe(label);
  });
});
