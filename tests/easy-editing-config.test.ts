import { describe, expect, it } from "vitest";
import { getTemplatePackage } from "../src/features/templates/template-registry";
import { getEasyEditingGroups } from "../src/features/templates/easy-editing-config";

describe("template-specific Easy Editing navigation", () => {
  it("provides BioStudio storefront areas from the actual template document", () => {
    const template = getTemplatePackage("bio-studio");
    expect(template).toBeDefined();
    const groups = getEasyEditingGroups(template!.manifest.id, template!.defaultDocument);
    expect(groups.map((group) => group.id)).toEqual(["design", "colours", "profile", "services", "products", "reviews", "contact"]);
    expect(groups.find((group) => group.id === "products")?.sectionTypes).toContain("products");
  });

  it("provides SkillBridge course, faculty and admission areas", () => {
    const template = getTemplatePackage("skillbridge-education");
    expect(template).toBeDefined();
    const groups = getEasyEditingGroups(template!.manifest.id, template!.defaultDocument);
    expect(groups.map((group) => group.id)).toEqual(["design", "colours", "academy", "courses", "faculty", "admissions", "contact"]);
    expect(groups.find((group) => group.id === "admissions")?.sectionTypes).toEqual(["enquiry_form"]);
  });

  it("does not expose editing areas for sections absent from a document", () => {
    const template = getTemplatePackage("skillbridge-education");
    expect(template).toBeDefined();
    const document = { ...template!.defaultDocument, sections: template!.defaultDocument.sections.filter((section) => section.type !== "portfolio") };
    expect(getEasyEditingGroups(template!.manifest.id, document).some((group) => group.id === "faculty")).toBe(false);
  });

  it("falls back to section-driven groups for other registered packages", () => {
    const document = { site: { title: "Demo", description: "" }, sections: [{ id: "s1", type: "hero", enabled: true, props: {} }], registration: { fields: [] }, metadata: {} };
    expect(getEasyEditingGroups("other-template", document).map((group) => group.id)).toEqual(["hero"]);
  });
});