import { describe, expect, it } from "vitest";
import { listPublishedTemplates, listTemplatePackages } from "@/features/templates/template-registry";
import { filterCustomerTemplates, toCustomerTemplateSummary } from "@/features/templates/customer-catalogue";

describe("customer-facing published template catalogue", () => {
  it("publishes the two launch templates and the rental gallery pilot", () => {
    const packages = listTemplatePackages();
    expect(packages.map((item) => item.manifest.publicationStatus)).toEqual(["published", "published", "published"]);
    expect(listPublishedTemplates().map((item) => item.manifest.slug)).toEqual(["bio-studio", "skillbridge-education", "rent-anything-auto"]);
    expect(filterCustomerTemplates(packages).map((item) => item.slug)).toEqual(["bio-studio", "skillbridge-education", "rent-anything-auto"]);
  });

  it("projects only safe public catalogue metadata", () => {
    const packages = listPublishedTemplates();
    expect(packages).toHaveLength(3);
    const summaries = packages.map(toCustomerTemplateSummary);
    expect(summaries[0]).toMatchObject({ id: "tpl_biostudio_v1", slug: "bio-studio", version: "1.1.0", category: "business", editorMode: "easy" });
    expect(summaries[1]).toMatchObject({ id: "tpl_skillbridge_education_v1", slug: "skillbridge-education", version: "1.1.0", category: "education", editorMode: "easy" });
    expect(summaries[2]).toMatchObject({ id: "tpl_rentanything_auto_v1", slug: "rent-anything-auto", version: "1.0.0", category: "business", editorMode: "easy" });
    for (const summary of summaries) {
      expect(summary).not.toHaveProperty("source");
      expect(summary).not.toHaveProperty("schema");
      expect(summary).not.toHaveProperty("defaultDocument");
    }
  });

  it("filters the published catalogue by category and searchable text", () => {
    const packages = listPublishedTemplates();
    expect(filterCustomerTemplates(packages, { category: "education" }).map((item) => item.slug)).toEqual(["skillbridge-education"]);
    expect(filterCustomerTemplates(packages, { category: "business" }).map((item) => item.slug)).toEqual(["bio-studio", "rent-anything-auto"]);
    expect(filterCustomerTemplates(packages, { query: "jewellery" }).map((item) => item.slug)).toEqual(["bio-studio"]);
    expect(filterCustomerTemplates(packages, { query: "coaching", category: "education" }).map((item) => item.slug)).toEqual(["skillbridge-education"]);
    expect(filterCustomerTemplates(packages, { query: "rental" }).map((item) => item.slug)).toEqual(["rent-anything-auto"]);
    expect(filterCustomerTemplates(packages, { query: "does not exist" })).toEqual([]);
  });

  it("still fails closed for an unapproved package projection", () => {
    const original = listTemplatePackages()[0];
    const unpublished = { ...original, manifest: { ...original.manifest, publicationStatus: "unpublished" as const } };
    expect(toCustomerTemplateSummary(unpublished)).toBeNull();
    expect(filterCustomerTemplates([unpublished])).toEqual([]);
  });
});
