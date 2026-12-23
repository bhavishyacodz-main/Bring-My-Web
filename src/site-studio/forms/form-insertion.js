import { UNIVERSAL_FORM_REGISTRY, validateUniversalFormLibraryDefinition } from "./form-catalogue.js";

function createSectionId() {
  const suffix = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID().replace(/-/g, "").slice(0, 12)
    : Math.random().toString(36).slice(2, 14).padEnd(12, "0");
  return "sec_form_" + suffix.toLowerCase();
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
