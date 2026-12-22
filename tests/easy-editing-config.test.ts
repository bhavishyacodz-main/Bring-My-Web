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
    expect(groups.map((group) => group.id)).toEqual(["design", "colours", "academy", "student-confidence", "courses", "questions", "faculty", "admissions", "next-step", "contact"]);
    expect(groups.find((group) => group.id === "student-confidence")?.sectionTypes).toEqual(["trust_bar", "why_choose_us", "testimonials"]);
    expect(groups.find((group) => group.id === "courses")?.sectionTypes).toEqual(["services", "pricing"]);
    expect(groups.find((group) => group.id === "questions")?.sectionTypes).toEqual(["faq"]);
    expect(groups.find((group) => group.id === "admissions")?.sectionTypes).toEqual(["enquiry_form"]);
    expect(groups.find((group) => group.id === "next-step")?.sectionTypes).toEqual(["final_cta"]);
  });

  it("covers every enabled section in both launch templates with a package-specific guided area", () => {
    for (const slug of ["bio-studio", "skillbridge-education"]) {
      const template = getTemplatePackage(slug);
      expect(template).toBeDefined();
      const groups = getEasyEditingGroups(template!.manifest.id, template!.defaultDocument);
      const covered = new Set(groups.flatMap((group) => group.sectionTypes));
      const uncovered = template!.defaultDocument.sections
        .filter((section) => section.enabled !== false && !covered.has(section.type))
        .map((section) => section.type);
      expect(uncovered, slug + " enabled sections missing from guided navigation").toEqual([]);
    }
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