import { describe, expect, it } from "vitest";
import { getTemplatePackage } from "@/features/templates/template-registry";
import { cloneTemplateDefaultDocument } from "@/features/templates/validate-template-document";
import { applyProfessionalOperation } from "@/features/templates/professional-editor-model";

describe("Professional Editing operation contract", () => {
  it("changes only a property declared by the selected section schema", () => {
    const template = getTemplatePackage("bio-studio")!;
    const document = cloneTemplateDefaultDocument(template);
    const section = document.sections.find((item) => template.schema.sections.find((definition) => definition.type === item.type)?.propsSchema.properties?.headline);
    expect(section).toBeDefined();
    const next = applyProfessionalOperation(document, template, {
      type: "set-section-property", sectionId: section!.id, path: "props.headline", value: "Updated title"
    });
    expect(next.sections.find((item) => item.id === section!.id)?.props.headline).toBe("Updated title");
    expect(document.sections.find((item) => item.id === section!.id)?.props.headline).not.toBe("Updated title");
  });

  it("rejects unregistered paths and extra operation fields", () => {
    const template = getTemplatePackage("bio-studio")!;
    const document = cloneTemplateDefaultDocument(template);
    const section = document.sections[0];
    expect(() => applyProfessionalOperation(document, template, {
      type: "set-section-property", sectionId: section.id, path: "props.untrusted", value: "x"
    })).toThrow(/registered template schema/);
    expect(() => applyProfessionalOperation(document, template, {
      type: "set-section-enabled", sectionId: section.id, enabled: false, ownerId: "untrusted"
    } as never)).toThrow(/fields are not allowed/);
  });

  it("protects required sections and toggles optional section visibility", () => {
    const template = getTemplatePackage("bio-studio")!;
    const document = cloneTemplateDefaultDocument(template);
    const required = document.sections.find((item) => template.schema.sections.find((definition) => definition.type === item.type)?.required)!;
    expect(() => applyProfessionalOperation(document, template, {
      type: "set-section-enabled", sectionId: required.id, enabled: false
    })).toThrow(/required template section/);
    const optional = document.sections.find((item) => !template.schema.sections.find((definition) => definition.type === item.type)?.required);
    if (!optional) throw new Error("Fixture needs an optional section.");
    const next = applyProfessionalOperation(document, template, {
      type: "set-section-enabled", sectionId: optional.id, enabled: false
    });
    expect(next.sections.find((item) => item.id === optional.id)?.enabled).toBe(false);
  });

  it("reorders sections immutably and treats boundaries as no-ops", () => {
    const template = getTemplatePackage("bio-studio")!;
    const document = cloneTemplateDefaultDocument(template);
    const first = document.sections[0];
    const second = document.sections[1];
    const moved = applyProfessionalOperation(document, template, {
      type: "move-section", sectionId: second.id, direction: "up"
    });
    expect(moved.sections[0].id).toBe(second.id);
    expect(document.sections[0].id).toBe(first.id);
    expect(applyProfessionalOperation(document, template, {
      type: "move-section", sectionId: first.id, direction: "up"
    })).toBe(document);
  });

  it("rejects missing sections and unsupported operations", () => {
    const template = getTemplatePackage("bio-studio")!;
    const document = cloneTemplateDefaultDocument(template);
    expect(() => applyProfessionalOperation(document, template, {
      type: "move-section", sectionId: "missing", direction: "down"
    })).toThrow(/no longer exists/);
    expect(() => applyProfessionalOperation(document, template, { type: "run-script" } as never)).toThrow(/Unsupported/);
  });
});
