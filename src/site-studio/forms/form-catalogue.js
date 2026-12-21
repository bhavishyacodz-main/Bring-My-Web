import { validateUniversalFormDefinition } from "./form-contract.js";
export { UNIVERSAL_FORM_LIBRARY, getUniversalFormLibraryDefinition, listUniversalFormLibraryDefinitions, validateUniversalFormLibraryDefinition } from "./universal-form-library.js";

const CONTACT_FORM = {
  contract: "dimw.form",
  contractVersion: 1,
  formId: "contact.basic",
  formVersion: 1,
  categoryId: "contact",
  title: "Contact form",
  description: "A simple way for visitors to contact the business.",
  tier: "free",
  lifecycle: "active",
  submission: { adapter: "legacy-enquiry-v1", mode: "mapped-enquiry" },
  fields: [
    { id: "full_name", type: "text", label: "Your name", required: true, placeholder: "Enter your name", constraints: { minLength: 2, maxLength: 80 }, mapping: "sender_name" },
    { id: "email", type: "email", label: "Email address", required: false, placeholder: "you@example.com", constraints: { maxLength: 254 }, mapping: "sender_email" },
    { id: "phone", type: "tel", label: "Phone number", required: false, constraints: { maxLength: 24 }, mapping: "sender_phone" },
    { id: "message", type: "textarea", label: "Your message", required: true, placeholder: "How can we help?", constraints: { minLength: 5, maxLength: 3000 }, mapping: "message" }
  ],
  layouts: [
    { layoutId: "form.card", layoutVersion: 1, tier: "free" },
    { layoutId: "form.minimal", layoutVersion: 1, tier: "free" }
  ],
  requirements: { fieldTypes: ["text", "email", "tel", "textarea"], submissionAdapters: ["legacy-enquiry-v1"], themeAdapter: "dimw-form-theme-v1" },
  preview: { fixtureId: "contact.basic.preview.v1" }
};

const INQUIRY_FORM = {
  ...CONTACT_FORM,
  formId: "inquiry.general",
  title: "General inquiry",
  description: "A straightforward form for questions about a business or service.",
  fields: [
    { id: "full_name", type: "text", label: "Your name", required: true, constraints: { minLength: 2, maxLength: 80 }, mapping: "sender_name" },
    { id: "email", type: "email", label: "Email address", required: false, constraints: { maxLength: 254 }, mapping: "sender_email" },
    { id: "phone", type: "tel", label: "Phone number", required: false, constraints: { maxLength: 24 }, mapping: "sender_phone" },
    { id: "message", type: "textarea", label: "What would you like to ask?", required: true, constraints: { minLength: 5, maxLength: 3000 }, mapping: "message" }
  ],
  preview: { fixtureId: "inquiry.general.preview.v1" }
};

function deepFreeze(value) {
  if (!value || typeof value !== "object" || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const child of Object.values(value)) deepFreeze(child);
  return value;
}

export function createUniversalFormRegistry(definitions) {
  if (!Array.isArray(definitions)) throw new TypeError("Form definitions must be supplied as an array.");
  const byVersion = new Map();
  for (const definition of definitions) {
    const issues = validateUniversalFormDefinition(definition);
    if (issues.length) {
      const error = new Error("Invalid universal form definition: " + issues.map((item) => item.path + " [" + item.code + "]").join("; "));
      error.issues = issues;
      throw error;
    }
    const key = definition.formId + "@" + definition.formVersion;
    if (byVersion.has(key)) throw new Error("Duplicate universal form version: " + key);
    byVersion.set(key, deepFreeze(structuredClone(definition)));
  }
  return Object.freeze({
    get(formId, formVersion) {
      return byVersion.get(formId + "@" + formVersion) || null;
    },
    list({ categoryId, includeInactive = false } = {}) {
      return [...byVersion.values()]
        .filter((item) => !categoryId || item.categoryId === categoryId)
        .filter((item) => includeInactive || item.lifecycle === "active")
        .sort((a, b) => a.title.localeCompare(b.title));
    },
    has(formId, formVersion) {
      return byVersion.has(formId + "@" + formVersion);
    }
  });
}

export const UNIVERSAL_FORM_REGISTRY = createUniversalFormRegistry([CONTACT_FORM, INQUIRY_FORM]);
