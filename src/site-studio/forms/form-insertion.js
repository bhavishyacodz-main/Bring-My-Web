import { UNIVERSAL_FORM_REGISTRY, validateUniversalFormLibraryDefinition } from "./form-catalogue.js";

function createSectionId() {
  const suffix = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID().replace(/-/g, "").slice(0, 12)
    : Math.random().toString(36).slice(2, 14).padEnd(12, "0");
  return "sec_form_" + suffix.toLowerCase();
}

export function createUniversalFormSection({ manifest, formId, formVersion, layoutId, layoutVersion } = {}) {
  const sectionDefinition = manifest?.sections?.find((item) => item.type === "universal_form");
  if (!sectionDefinition || sectionDefinition.required !== false || sectionDefinition.singleton !== false) {
    throw new TypeError("This template has not registered repeatable universal forms.");
  }
  const form = UNIVERSAL_FORM_REGISTRY.get(formId, formVersion);
  if (!form || form.lifecycle !== "active") throw new TypeError("The selected form is not available.");
  const layout = form.layouts.find((item) => item.layoutId === layoutId && item.layoutVersion === layoutVersion);
  if (!layout) throw new TypeError("The selected form layout is not available.");
  return {
    id: createSectionId(),
    type: "universal_form",
    enabled: true,
    props: { formId, formVersion, layoutId, layoutVersion, titleOverride: "", descriptionOverride: "", submitLabelOverride: "" }
  };
}

export function insertUniversalFormBeforeFooter(document, section) {
  if (!document || !Array.isArray(document.sections) || section?.type !== "universal_form") {
    throw new TypeError("A valid site document and universal form section are required.");
  }
  if (document.sections.some((item) => item.id === section.id)) {
    throw new TypeError("The universal form section ID already exists.");
  }
  const next = [...document.sections];
  const footerIndex = next.findIndex((item) => item.type === "footer");
  next.splice(footerIndex < 0 ? next.length : footerIndex, 0, section);
  return { ...document, sections: next };
}


export function createUniversalFormLibrarySection({ manifest, form } = {}) {
  const sectionDefinition = manifest?.sections?.find((item) => item.type === "universal_form");
  if (!sectionDefinition || sectionDefinition.required !== false || sectionDefinition.singleton !== false) {
    throw new TypeError("This template has not registered repeatable universal forms.");
  }
  if (!form || typeof form.formId !== "string" || form.contractVersion !== "1.0.0") {
    throw new TypeError("A validated Universal Form Library definition is required.");
  }
  validateUniversalFormLibraryDefinition(form);
  return {
    id: createSectionId(),
    type: "universal_form",
    enabled: true,
    props: {
      formId: form.formId,
      formVersion: 1,
      formConfig: JSON.stringify(form)
    }
  };
}
