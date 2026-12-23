import { describe, expect, it } from "vitest";
import { buildCatalogueSamplePreview, buildSamplePreview, sampleImageFallback } from "../src/features/templates/sample-preview.js";
import { getTemplatePackage } from "../src/features/templates/template-registry";
import type { SiteDocument } from "../src/features/templates/template-types";

describe("sample preview image fallbacks", () => {
  it("uses a distinct local illustration for the bracelet sample", () => {
    expect(sampleImageFallback("__bmw_sample_shop-bracelet")).toBe("/sample-content/shop-bracelet.svg");
    expect(sampleImageFallback("__bmw_sample_shop-bracelet")).not.toBe(
      sampleImageFallback("__bmw_sample_shop-product"),
    );
  });

  it("does not resolve arbitrary or customer-owned asset identifiers as sample art", () => {
    expect(sampleImageFallback("customer-upload-123")).toBeUndefined();
    expect(sampleImageFallback("__bmw_sample_unknown")).toBeUndefined();
    expect(sampleImageFallback("")).toBeUndefined();
  });

  it("leaves documents and asset maps untouched when sample content is disabled", () => {
    const document = { sections: [{ id: "hero", type: "hero", enabled: true, props: { heroImageAssetId: "" } }] };
    const assetUrls = { customerAsset: "/private/customer-image.webp" };
    const result = buildSamplePreview("tpl_biostudio_v1", document, assetUrls, false);
    expect(result.document).toBe(document);
    expect(result.assetUrls).toBe(assetUrls);
  });


  it("keeps BioStudio and SkillBridge image enrichment isolated to preview copies", () => {
    const bio = getTemplatePackage("bio-studio")!;
    const skill = getTemplatePackage("skillbridge-education")!;
    const bioPreview = buildSamplePreview("tpl_biostudio_v1", bio.defaultDocument, {}, true);
    const skillPreview = buildSamplePreview("tpl_skillbridge_education_v1", skill.defaultDocument, {}, true);

    const bioHero = bioPreview.document.sections.find((section: SiteDocument["sections"][number]) => section.type === "hero")!;
    const bioProducts = bioPreview.document.sections.find((section: SiteDocument["sections"][number]) => section.type === "products")!;
    expect(bioHero.props.heroImageAssetId).toBe("__bmw_sample_shop-service");
    expect(bioProducts.props.items.every((item: { assetId: string }) => item.assetId.startsWith("__bmw_sample_"))).toBe(true);
    expect(bio.defaultDocument.sections.find((section: SiteDocument["sections"][number]) => section.type === "hero")!.props.heroImageAssetId).toBe("");

    const courses = skillPreview.document.sections.find((section: SiteDocument["sections"][number]) => section.type === "services")!;
    expect(courses.props.items.every((item: { assetId: string }) => item.assetId === "__bmw_sample_study")).toBe(true);
    const originalCourseItems = skill.defaultDocument.sections.find((section: SiteDocument["sections"][number]) => section.type === "services")?.props.items;
    expect(Array.isArray(originalCourseItems)).toBe(true);
    expect(Array.isArray(originalCourseItems) && originalCourseItems.every((item) =>
      item !== null && typeof item === "object" && !Array.isArray(item) && item.assetId === "",
    )).toBe(true);
    expect(skillPreview.document.metadata.templateFamily).toBe("skillbridge-education");

    const catalogue = buildCatalogueSamplePreview("tpl_skillbridge_education_v1", skill.defaultDocument, {}, true);
    const originalFaculty = skill.defaultDocument.sections.find((section: SiteDocument["sections"][number]) => section.type === "portfolio")!;
    const previewFaculty = catalogue.document.sections.find((section: SiteDocument["sections"][number]) => section.type === "portfolio")!;
    expect(originalFaculty.enabled).toBe(false);
    expect(originalFaculty.props.items).toHaveLength(0);
    expect(previewFaculty.enabled).toBe(true);
    expect(previewFaculty.props.items[0].id).toBe("sample_mentor_1");
  });

  it("adds Gym imagery only to editor and catalogue preview copies", () => {
    const gym = getTemplatePackage("gym-membership-manager")!;
    const preview = buildSamplePreview("tpl_gym_membership_manager_v1", gym.defaultDocument, {}, true);
    const catalogue = buildCatalogueSamplePreview("tpl_gym_membership_manager_v1", gym.defaultDocument, {}, true);
    const hero = preview.document.sections.find((section: SiteDocument["sections"][number]) => section.type === "hero")!;
    const catalogueHero = catalogue.document.sections.find((section: SiteDocument["sections"][number]) => section.type === "hero")!;
    expect(hero.props.heroImageAssetId).toBe("__bmw_sample_gym-training");
    expect(catalogueHero.props.heroImageAssetId).toBe("__bmw_sample_gym-training");
    expect(gym.defaultDocument.sections.find((section: SiteDocument["sections"][number]) => section.type === "hero")!.props.heroImageAssetId).toBe("");
    expect((preview.assetUrls as Record<string, string>)["__bmw_sample_gym-training"]).toContain("images.pexels.com");
  });

  it("preserves a configured customer image while filling only an empty sample slot", () => {
    const document = {
      sections: [{
        id: "products",
        type: "products",
        enabled: true,
        props: {
          items: [
            { id: "existing", assetId: "customer-upload-123" },
            { id: "empty", assetId: "" },
          ],
        },
      }],
    };
    const result = buildSamplePreview("tpl_biostudio_v1", document, {}, true);
    const items = result.document.sections[0].props.items as Array<{ id: string; assetId: string }>;
    expect(items[0].assetId).toBe("customer-upload-123");
    expect(items[1].assetId).toBe("__bmw_sample_shop-product");
    expect((result.assetUrls as Record<string, string>)["__bmw_sample_shop-product"]).toContain("images.pexels.com");
    expect(document.sections[0].props.items[1].assetId).toBe("");
  });

  it("alternates only inserted product fallbacks when customer images are interspersed", () => {
    const document = {
      sections: [{
        id: "products",
        type: "products",
        enabled: true,
        props: {
          items: [
            { id: "customer-one", assetId: "customer-upload-one" },
            { id: "empty-one", assetId: "" },
            { id: "customer-two", assetId: "customer-upload-two" },
            { id: "empty-two", assetId: "" },
          ],
        },
      }],
    };
    const result = buildSamplePreview("tpl_biostudio_v1", document, {}, true);
    const items = result.document.sections[0].props.items as Array<{ id: string; assetId: string }>;
    expect(items.map((item) => item.assetId)).toEqual([
      "customer-upload-one",
      "__bmw_sample_shop-product",
      "customer-upload-two",
      "__bmw_sample_shop-bracelet",
    ]);
    expect(document.sections[0].props.items.map((item) => item.assetId)).toEqual([
      "customer-upload-one", "", "customer-upload-two", "",
    ]);
  });
});
