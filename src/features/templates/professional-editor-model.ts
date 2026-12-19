import type { SiteDocument, TemplatePackage } from "./template-types";
import { validateTemplateDocument } from "./validate-template-document";

export const PROFESSIONAL_HISTORY_LIMIT = 50;

export type ProfessionalEditOperation =
  | { type: "set-section-property"; sectionId: string; path: string; value: import("./template-types").JsonValue }
  | { type: "set-section-enabled"; sectionId: string; enabled: boolean }
  | { type: "move-section"; sectionId: string; direction: "up" | "down" };

function assertExactKeys(operation: Record<string, unknown>, allowed: readonly string[]) {
  if (Object.keys(operation).some((key) => !allowed.includes(key))) {
    throw new TypeError("Unsupported Professional Editing operation fields are not allowed.");
  }
}

function validateCandidate(document: SiteDocument, template: TemplatePackage): SiteDocument {
  const result = validateTemplateDocument(document, template);
  if (!result.valid) {
    throw new TypeError("This Professional Editing operation does not satisfy the registered template document schema.");
  }
  return document;
}

/** Apply one allowlisted Professional operation to the canonical template document. */
export function applyProfessionalOperation(
  document: SiteDocument,
  template: TemplatePackage,
  operation: ProfessionalEditOperation
): SiteDocument {
  if (!operation || typeof operation !== "object" || Array.isArray(operation)) {
    throw new TypeError("A Professional Editing operation is required.");
  }

  let next: SiteDocument;
  if (operation.type === "set-section-property") {
    assertExactKeys(operation as unknown as Record<string, unknown>, ["type", "sectionId", "path", "value"]);
    const section = document.sections.find((item) => item.id === operation.sectionId);
    if (!section) throw new Error("The selected section no longer exists.");
    const definition = template.schema.sections.find((item) => item.type === section.type);
    if (!definition) throw new Error("The selected section is not registered by this template.");
    if (!/^props\\.[A-Za-z][A-Za-z0-9_]*$/.test(operation.path)) {
      throw new TypeError("Professional Editing only accepts a direct, registered section property path.");
    }
    const key = operation.path.slice("props.".length);
    if (!definition.propsSchema.properties?.[key]) {
      throw new TypeError("Professional Editing can only change properties declared by the registered template schema.");
    }
    next = {
      ...document,
      sections: document.sections.map((item) => item.id === section.id
        ? { ...item, props: { ...item.props, [key]: operation.value } }
        : item)
    };
  } else if (operation.type === "set-section-enabled") {
    assertExactKeys(operation as unknown as Record<string, unknown>, ["type", "sectionId", "enabled"]);
    if (typeof operation.enabled !== "boolean") throw new TypeError("Section enabled state must be boolean.");
    const section = document.sections.find((item) => item.id === operation.sectionId);
    if (!section) throw new Error("The selected section no longer exists.");
    const definition = template.schema.sections.find((item) => item.type === section.type);
    if (!definition) throw new Error("The selected section is not registered by this template.");
    if (definition.required && !operation.enabled) throw new TypeError("A required template section cannot be disabled.");
    next = {
      ...document,
      sections: document.sections.map((item) => item.id === section.id ? { ...item, enabled: operation.enabled } : item)
    };
  } else if (operation.type === "move-section") {
    assertExactKeys(operation as unknown as Record<string, unknown>, ["type", "sectionId", "direction"]);
    if (operation.direction !== "up" && operation.direction !== "down") {
      throw new TypeError("Section movement direction must be up or down.");
    }
    const index = document.sections.findIndex((item) => item.id === operation.sectionId);
    if (index < 0) throw new Error("The selected section no longer exists.");
    const target = index + (operation.direction === "up" ? -1 : 1);
    if (target < 0 || target >= document.sections.length) return document;
    const sections = document.sections.slice();
    [sections[index], sections[target]] = [sections[target], sections[index]];
    next = { ...document, sections };
  } else {
    throw new TypeError("Unsupported Professional Editing operation.");
  }

  return validateCandidate(next, template);
}
