import { describe, expect, it } from "vitest";
import { listTemplatePackages } from "@/features/templates/template-registry";
import { filterCustomerTemplates, toCustomerTemplateSummary } from "@/features/templates/customer-catalogue";

describe("customer-facing published template catalogue", () => {
  it("does not expose either launch template before publication approval", () => {
    const packages = listTemplatePackages();
    expect(packages.map((item) => item.manifest.publicationStatus)).toEqual(["unpublished", "unpublished"]);
    expect(filterCustomerTemplates(packages)).toEqual([]);
    expect(toCustomerTemplateSummary(packages[0])).toBeNull();
    expect(toCustomerTemplateSummary(packages[1])).toBeNull();
  });

  it("projects only safe public catalogue metadata after explicit publication", () => {
    const packages = listTemplatePackages().map((item) => ({
      ...item,
      manifest: { ...item.manifest, publicationStatus: "published" as const },
    }));
    const summaries = filterCustomerTemplates(packages);
    expect(summaries).toHaveLength(2);
    expect(summaries[0]).toMatchObject({
      id: "tpl_biostudio_v1",
      slug: "bio-studio",
      version: "1.0.0",
      category: "business",
      editorMode: "easy",
    });
    expect(summaries[0]).not.toHaveProperty("source");
    expect(summaries[0]).not.toHaveProperty("schema");
    expect(summaries[0]).not.toHaveProperty("defaultDocument");
  });

  it("filters published catalogue metadata by category and searchable text", () => {
    const packages = listTemplatePackages().map((item) => ({
      ...item,
      manifest: { ...item.manifest, publicationStatus: "published" as const },
    }));
    expect(filterCustomerTemplates(packages, { category: "education" }).map((item) => item.slug))
      .toEqual(["skillbridge-education"]);
    expect(filterCustomerTemplates(packages, { query: "jewellery" }).map((item) => item.slug))
      .toEqual(["bio-studio"]);
    expect(filterCustomerTemplates(packages, { query: "does not exist" })).toEqual([]);
  });
});
