import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { getTemplatePackage, validateDocumentForTemplate } from "../src/features/templates/template-registry";
import { BIO_BUTTONS, SKILL_STYLES, applyBioDesign, applyBioStyle, applySkillPalette, applySkillStyle, currentSkillStyle, resolveBioDesign, skillPalette } from "../src/features/templates/design-presets";
import type { JsonValue, SiteDocument } from "../src/features/templates/template-types";
import { getSkillFormFields, skillFormPayload } from "../src/features/templates/packages/skillbridge-education/v1/flow-form.js";
import { SKILL_PACKAGE } from "../src/site-studio/packages/skillbridge-education/design-presets.js";
import { resetBioPalette } from "../src/site-studio/packages/bio-studio/design-presets.js";
import { LEAD_PACKAGE, applyCreativePalette, applyCreativeStyle, creativeCropRatio, creativePalette, creativePresets, creativeStyleLabel, currentCreativeStyle, resetCreativePalette } from "../src/site-studio/packages/business-creative-presets.js";


function jsonRecords(value: JsonValue | undefined): Record<string, JsonValue>[] {
  if (!Array.isArray(value)) throw new Error("Expected a JSON array.");
  return value.map((item) => {
    if (item === null || typeof item !== "object" || Array.isArray(item)) throw new Error("Expected a JSON object.");
    return item;
  });
}

describe("migrated template design presets", () => {
  it("ships distinct, schema-valid starter compositions for both template families", () => {
    const bio = getTemplatePackage("bio-studio");
    const skill = getTemplatePackage("skillbridge-education");
    expect(bio).toBeDefined();
    expect(skill).toBeDefined();

    const bioHeader = bio!.defaultDocument.sections.find((section: SiteDocument["sections"][number]) => section.type === "header")!;
    const bioHero = bio!.defaultDocument.sections.find((section: SiteDocument["sections"][number]) => section.type === "hero")!;
    const bioProducts = bio!.defaultDocument.sections.find((section: SiteDocument["sections"][number]) => section.type === "products")!;
    expect(bioHeader.props.navItems).toEqual([
      { id: "nav_products", title: "Shop", url: "#sec_products" },
      { id: "nav_contact", title: "Contact", url: "#sec_contact_info" },
    ]);
    expect(bioHeader.props.showCta).toBe(true);
    expect(bioHero.props.layoutVariant).toBe("split");
    expect(bioProducts.props.items).toHaveLength(2);
    expect(jsonRecords(bioProducts.props.items).every((item) => item.assetId === "")).toBe(true);
    expect(bio!.defaultDocument.metadata.templateFamily).toBe("bio-studio");
    expect(resolveBioDesign(bio!.defaultDocument)).toMatchObject({
      palette: "rose",
      header: "compact",
      products: "grid",
      font: "editorial",
      button: "pill",
      contact: "card",
      footer: "split",
    });
    expect(bioHero.props.heroImageAssetId).toBe("");
    expect(bioHeader.props.logoAssetId).toBe("");


    const skillHeader = skill!.defaultDocument.sections.find((section: SiteDocument["sections"][number]) => section.type === "header")!;
    const skillHero = skill!.defaultDocument.sections.find((section: SiteDocument["sections"][number]) => section.type === "hero")!;
    const courses = skill!.defaultDocument.sections.find((section: SiteDocument["sections"][number]) => section.type === "services")!;
    expect(jsonRecords(skillHeader.props.navItems).map((item) => item.url)).toEqual([
      "#sec_services", "#sec_about", "#sec_faq",
    ]);
    expect(skillHero.props.layoutVariant).toBe("split-screen");
    expect(courses.props.layoutVariant).toBe("image-led-grid");
    expect(currentSkillStyle(skill!.defaultDocument)).toBe("academy");
    expect(skillPalette(skill!.defaultDocument)).toBe("academy");
    const noActiveStyledSections = {
      ...skill!.defaultDocument,
      sections: skill!.defaultDocument.sections.map((section: SiteDocument["sections"][number]) =>
        ({ ...section, enabled: false }),
      ),
    };
    expect(currentSkillStyle(noActiveStyledSections)).toBe("");

    const disabledLayoutMismatch = {
      ...skill!.defaultDocument,
      sections: skill!.defaultDocument.sections.map((section: SiteDocument["sections"][number]) =>
        section.enabled === false
          ? { ...section, props: { ...section.props, layoutVariant: "unselected-layout" } }
          : section,
      ),
    };
    expect(currentSkillStyle(disabledLayoutMismatch)).toBe("academy");
    expect(skillHero.props.heroImageAssetId).toBe("");
    expect(skillHeader.props.logoAssetId).toBe("");
    expect(skill!.defaultDocument.sections.find((section: SiteDocument["sections"][number]) => section.type === "about")!.props.imageAssetId).toBe("");

    expect(courses.props.items).toHaveLength(3);
    expect(jsonRecords(courses.props.items).every((item) => item.assetId === "")).toBe(true);
    expect(skill!.defaultDocument.metadata.templateFamily).toBe("skillbridge-education");

    expect(validateDocumentForTemplate("bio-studio", bio!.defaultDocument).valid).toBe(true);
    expect(validateDocumentForTemplate("skillbridge-education", skill!.defaultDocument).valid).toBe(true);
  });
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

  it("styles every enabled SkillBridge section with a package-supported layout in every complete preset", () => {
    const template = getTemplatePackage("skillbridge-education");
    expect(template).toBeDefined();
    const styledTypes = template!.defaultDocument.sections
      .filter((section) => section.enabled !== false && typeof section.props.layoutVariant === "string")
      .map((section) => section.type);

    for (const [styleId, style] of Object.entries(SKILL_STYLES)) {
      for (const sectionType of styledTypes) {
        expect(style.layouts[sectionType as keyof typeof style.layouts], `${styleId} should style ${sectionType}`).toBeDefined();
      }
      const updated = applySkillStyle(template!.defaultDocument, styleId);
      for (const sectionType of styledTypes) {
        const section = updated.sections.find((item: SiteDocument["sections"][number]) => item.type === sectionType);
        expect(section?.props.layoutVariant).toBe(style.layouts[sectionType as keyof typeof style.layouts]);
      }
      expect(validateDocumentForTemplate("skillbridge-education", updated).valid).toBe(true);
    }
  });
});

describe("SkillBridge admission enquiry settings", () => {
  it("keeps name and message required by default and requires a visible contact method", () => {
    expect(getSkillFormFields()).toEqual([
      { key: "name", visible: true, required: true },
      { key: "email", visible: true, required: true },
      { key: "phone", visible: false, required: false },
      { key: "message", visible: true, required: true }
    ]);
    expect(getSkillFormFields({ showEmail: false, showPhone: true }).find((field) => field.key === "phone")?.required).toBe(true);
    expect(getSkillFormFields({ showEmail: false, showPhone: false })).toEqual([
      { key: "name", visible: true, required: true },
      { key: "email", visible: true, required: true },
      { key: "phone", visible: false, required: false },
      { key: "message", visible: true, required: true }
    ]);
    expect(() => skillFormPayload({ name: "Student", email: "", phone: "", message: "Question" }, { showEmail: false, showPhone: false })).toThrow("Please enter your email address.");
    expect(() => skillFormPayload({ name: "Student", email: "", phone: "", message: "Question" }, { showEmail: false, showPhone: true })).toThrow("Please enter your phone number.");
    expect(() => skillFormPayload({ name: "Student", email: "", phone: "", message: "Question" })).toThrow("Please enter your email address.");
    expect(() => skillFormPayload({ name: "Student", email: "", phone: "", message: "Question" }, { showEmail: true, showPhone: true })).toThrow("Please provide an email address or phone number.");
  });

  it("honours optional name and message settings in both field metadata and payload validation", () => {
    const props = { nameRequired: false, messageRequired: false, showEmail: true, showPhone: true };
    expect(getSkillFormFields(props).find((field) => field.key === "name")?.required).toBe(false);
    expect(getSkillFormFields(props).find((field) => field.key === "message")?.required).toBe(false);
    expect(skillFormPayload({ name: "  ", email: "student@example.com", phone: "", message: "  " }, props)).toEqual({
      name: "", email: "student@example.com", phone: "", message: ""
    });
  });

  it("still validates supplied contact details and enforces required fields", () => {
    expect(() => skillFormPayload({ name: "", email: "student@example.com", message: "Question" })).toThrow("Please enter your name.");
    expect(() => skillFormPayload({ name: "Student", email: "not-an-email", message: "Question" })).toThrow("Please enter a valid email address.");
    expect(() => skillFormPayload({ name: "Student", email: "student@example.com", phone: "abc", message: "Question" }, { showPhone: true })).toThrow("Please enter a valid phone number.");
  });
});


describe("registered creative appearance presets", () => {
  it("uses explicit labels and independent surface tokens for LeadFlow palettes and styles", () => {
    const presets = creativePresets(LEAD_PACKAGE);
    expect(presets.palettes.violet.label).toBe("Pearl Violet");
    expect(presets.palettes.copper.label).toBe("Warm Sand");
    expect(presets.palettes.graphite.label).toBe("Slate");
    for (const palette of Object.values(presets.palettes) as Array<{ surface: string }>) expect(palette.surface).toMatch(/^#[0-9a-f]{6}$/i);
    expect(presets.styles.academy.label).toBe("The Agency");
    expect(presets.styles.mentor.label).toBe("The Consultant");
    expect(presets.styles.campus.label).toBe("The Studio");
    expect(presets.styles.editorial.label).toBe("The Portfolio");
  });

  it("rejects unsupported packages and stored palettes instead of borrowing another template", () => {
    expect(() => creativePresets("tpl_unknown_template")).toThrow("Creative presets are not registered");
    const template = getTemplatePackage("skillbridge-education")!;
    const invalid = structuredClone(template.defaultDocument);
    invalid.metadata.theme = { ...((invalid.metadata.theme as unknown as Record<string, unknown> | null) ?? {}), preset: "unknown-stored-palette" };
    expect(() => creativePalette(SKILL_PACKAGE, invalid)).toThrow("Unsupported saved palette");
  });

  it("shows palette reset and unsupported-palette recovery in both template editors", () => {
    const bio = readFileSync(join(process.cwd(), "src/site-studio/packages/bio-studio/BioStackTools.jsx"), "utf8");
    const skill = readFileSync(join(process.cwd(), "src/site-studio/packages/skillbridge-education/SkillStackTools.jsx"), "utf8");
    expect(bio).toContain("Reset to default colours");
    expect(bio).toContain("Custom or unsupported palette");
    expect(bio).toContain("BIO_DEFAULT_PALETTE");
    expect(bio).toContain("typeof storedPalette!==\"string\"||!storedPalette");
    expect(skill).toContain("Reset to default colours");
    expect(skill).toContain("Custom or unsupported palette");
    expect(skill).toContain("typeof storedPalette!==\"string\"||!storedPalette");
    expect(skill).toContain("Confirm the layout change");
    expect(skill).toContain("Your text, photos and other website content will be preserved.");
  });

  it("provides explicit default-colour reset operations for BioStudio and SkillBridge", () => {
    const bio = getTemplatePackage("bio-studio")!;
    const bioDocument = structuredClone(bio.defaultDocument);
    bioDocument.metadata.theme = { ...((bioDocument.metadata.theme as unknown as Record<string, unknown> | null) ?? {}), preset: "luxury", overrides: { accent: "#123456" } };
    const bioReset = resetBioPalette(bioDocument);
    expect((bioReset.metadata.theme as Record<string, unknown>)?.preset).toBe("rose");
    expect((bioReset.metadata.theme as Record<string, unknown>)?.overrides).toEqual({});

    const skill = getTemplatePackage("skillbridge-education")!;
    const skillDocument = structuredClone(skill.defaultDocument);
    skillDocument.metadata.theme = { ...((skillDocument.metadata.theme as unknown as Record<string, unknown> | null) ?? {}), preset: "teal", overrides: { accent: "#123456" } };
    const skillReset = resetCreativePalette(SKILL_PACKAGE, skillDocument);
    expect((skillReset.metadata.theme as Record<string, unknown>)?.preset).toBe("academy");
    expect((skillReset.metadata.theme as Record<string, unknown>)?.overrides).toEqual({});
  });

  it("preserves customer colour overrides when selecting a registered palette", () => {
    const template = getTemplatePackage("skillbridge-education")!;
    const document = structuredClone(template.defaultDocument);
    document.metadata.theme = { ...((document.metadata.theme as unknown as Record<string, unknown> | null) ?? {}), overrides: { accent: "#123456" } };
    const updated = applyCreativePalette(SKILL_PACKAGE, document, "teal");
    expect((updated.metadata.theme as Record<string, unknown>)?.overrides).toEqual({ accent: "#123456" });
    expect(creativePalette(SKILL_PACKAGE, updated)).toBe("teal");
  });

  it("validates preset layouts against the template manifest and preserves customer content", () => {
    const template = getTemplatePackage("skillbridge-education")!;
    const manifest = { ...template.schema, packageId: template.manifest.id, name: template.manifest.name };
    const document = structuredClone(template.defaultDocument);
    const originalServices = structuredClone(document.sections.find((section: { type: string; props: Record<string, unknown> }) => section.type === "services")?.props.items);
    expect(() => applyCreativeStyle(SKILL_PACKAGE, document, "mentor")).toThrow("A template manifest is required");
    const styled = applyCreativeStyle(SKILL_PACKAGE, document, "mentor", { manifest, confirmReplaceCustom: true });
    expect(currentCreativeStyle(SKILL_PACKAGE, styled)).toBe("mentor");
    expect(styled.sections.find((section: { type: string; props: Record<string, unknown> }) => section.type === "services")?.props.items).toEqual(originalServices);
    expect(validateDocumentForTemplate("skillbridge-education", styled).valid).toBe(true);
    expect(creativeStyleLabel(SKILL_PACKAGE, styled)).toBe("The Mentor");
    expect(creativeCropRatio(styled, "hero")).toBe(4 / 3);
  });

  it("requires confirmation before replacing customized layouts and labels unmatched designs Custom layout", () => {
    const template = getTemplatePackage("skillbridge-education")!;
    const manifest = { ...template.schema, packageId: template.manifest.id, name: template.manifest.name };
    const document = structuredClone(template.defaultDocument);
    const customized = { ...document, sections: document.sections.map((section) => section.type === "hero"
      ? { ...section, props: { ...section.props, layoutVariant: "customer-custom-layout" } } : section) };
    expect(currentCreativeStyle(SKILL_PACKAGE, customized)).toBe("");
    expect(creativeStyleLabel(SKILL_PACKAGE, customized)).toBe("Custom layout");
    expect(() => applyCreativeStyle(SKILL_PACKAGE, customized, "mentor", { manifest })).toThrow("Confirm the layout change");
    const confirmed = applyCreativeStyle(SKILL_PACKAGE, customized, "mentor", { manifest, confirmReplaceCustom: true });
    expect(currentCreativeStyle(SKILL_PACKAGE, confirmed)).toBe("mentor");
  });

  it("uses a wide crop frame for a full-width hero layout", () => {
    const template = getTemplatePackage("skillbridge-education")!;
    const document = structuredClone(template.defaultDocument);
    const wide = { ...document, sections: document.sections.map((section) => section.type === "hero"
      ? { ...section, props: { ...section.props, layoutVariant: "visual-showcase" } } : section) };
    expect(creativeCropRatio(wide, "hero", "props.heroImageAssetId")).toBe(16 / 9);
  });
});
