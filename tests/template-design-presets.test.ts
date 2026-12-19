import { describe, expect, it } from "vitest";
import { getTemplatePackage, validateDocumentForTemplate } from "../src/features/templates/template-registry";
import { BIO_BUTTONS, applyBioDesign, applyBioStyle, applySkillPalette, applySkillStyle } from "../src/features/templates/design-presets";
import type { SiteDocument } from "../src/features/templates/template-types";

describe("migrated template design presets", () => {
  it("applies a BioStudio complete style and palette without changing section content", () => {
    const template = getTemplatePackage("bio-studio");
    expect(template).toBeDefined();
    const originalProducts = template!.defaultDocument.sections.find((section: SiteDocument["sections"][number]) => section.type === "products")?.props.items;
    const styled = applyBioStyle(template!.defaultDocument, "bento");
    const recoloured = applyBioDesign(styled, { palette: "sage" });
    expect(recoloured.metadata.bioDesign).toMatchObject({ header: "compact", products: "bento", font: "modern", button: "rounded" });
    expect(recoloured.metadata.theme).toMatchObject({ preset: "sage", overrides: {} });
    expect(recoloured.sections.find((section: SiteDocument["sections"][number]) => section.type === "products")?.props.items).toEqual(originalProducts);
    expect(validateDocumentForTemplate("bio-studio", recoloured).valid).toBe(true);
  });

  it("applies every original BioStudio button style without changing storefront content", () => {
    const template = getTemplatePackage("bio-studio");
    expect(template).toBeDefined();
    const originalProducts = template!.defaultDocument.sections.find((section: SiteDocument["sections"][number]) => section.type === "products")?.props.items;

    for (const button of BIO_BUTTONS) {
      const updated = applyBioDesign(template!.defaultDocument, { button });
      expect(updated.metadata.bioDesign).toMatchObject({ button });
      expect(updated.sections.find((section: SiteDocument["sections"][number]) => section.type === "products")?.props.items).toEqual(originalProducts);
      expect(validateDocumentForTemplate("bio-studio", updated).valid).toBe(true);
    }
  });

  it("applies SkillBridge style layouts and palette while retaining course content", () => {
    const template = getTemplatePackage("skillbridge-education");
    expect(template).toBeDefined();
    const originalCourses = template!.defaultDocument.sections.find((section: SiteDocument["sections"][number]) => section.type === "services")?.props.items;
    const styled = applySkillStyle(template!.defaultDocument, "mentor");
    const recoloured = applySkillPalette(styled, "teal");
    expect(recoloured.sections.find((section: SiteDocument["sections"][number]) => section.type === "services")?.props.layoutVariant).toBe("horizontal-editorial");
    expect(recoloured.sections.find((section: SiteDocument["sections"][number]) => section.type === "enquiry_form")?.props.layoutVariant).toBe("centered-card");
    expect(recoloured.metadata.theme).toMatchObject({ preset: "teal", overrides: {} });
    expect(recoloured.sections.find((section: SiteDocument["sections"][number]) => section.type === "services")?.props.items).toEqual(originalCourses);
    expect(validateDocumentForTemplate("skillbridge-education", recoloured).valid).toBe(true);
  });
});