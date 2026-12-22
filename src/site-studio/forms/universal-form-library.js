import contactForm from "./definitions/contact-form.json" with { type: "json" };
import customerFeedbackForm from "./definitions/customer-feedback.json" with { type: "json" };
import quoteRequestForm from "./definitions/quote-request.json" with { type: "json" };
import appointmentRequestForm from "./definitions/appointment-request.json" with { type: "json" };
import productInquiryForm from "./definitions/product-inquiry.json" with { type: "json" };
import serviceRequestForm from "./definitions/service-request.json" with { type: "json" };

const FORM_KEYS = new Set(["contractVersion","formId","formVersion","title","description","category","disclosureNotice","visualTheme","fields","approvedFieldPool","editingPolicy","submitButtonLabel","submissionAdapter","successMessage"]);
const FIELD_KEYS = new Set(["fieldId","type","label","placeholder","helperText","required","options","validation","display","editing"]);
const FIELD_TYPES = new Set(["text","email","phone","textarea","select","radio","checkbox","number","date","rating"]);
const CATEGORIES = new Set(["general","feedback","sales","scheduling","support"]);
const FORM_ID = /^[a-z][a-z0-9-]{1,39}$/;
const FIELD_ID = /^[a-z][a-z0-9_]{1,40}$/;

function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function assert(condition, message) {
  if (!condition) throw new TypeError("Invalid Universal Form definition: " + message);
}

function validateField(field, path) {
  assert(isRecord(field), path + " must be an object.");
  for (const key of Object.keys(field)) assert(FIELD_KEYS.has(key), path + " contains unsupported property " + key + ".");
  assert(typeof field.fieldId === "string" && FIELD_ID.test(field.fieldId), path + " has an invalid stable fieldId.");
  assert(FIELD_TYPES.has(field.type), path + " uses an unsupported field type.");
  assert(typeof field.label === "string" && field.label.trim().length > 0 && field.label.length <= 80, path + " has an invalid label.");
  assert(typeof field.required === "boolean", path + " must declare required as a boolean.");
  if (field.placeholder != null) assert(typeof field.placeholder === "string" && field.placeholder.length <= 120, path + " has an invalid placeholder.");
  if (field.helperText != null) assert(typeof field.helperText === "string" && field.helperText.length <= 160, path + " has invalid helper text.");
  assert(isRecord(field.validation), path + ".validation must be an object.");
  assert(isRecord(field.display) && ["full","half"].includes(field.display.width) && Number.isInteger(field.display.order) && field.display.order > 0, path + ".display is invalid.");
  assert(isRecord(field.editing), path + ".editing is required.");
  for (const key of ["canEditLabel","canEditPlaceholder","canToggleRequired","canRemove","canEditOptions"]) assert(typeof field.editing[key] === "boolean", path + ".editing." + key + " must be boolean.");
  if (["select","radio"].includes(field.type)) {
    assert(Array.isArray(field.options) && field.options.length >= 2 && field.options.length <= 15, path + " requires 2–15 options.");
    const values = new Set();
    for (const option of field.options) {
      assert(isRecord(option) && typeof option.value === "string" && /^[a-z0-9_-]+$/.test(option.value) && typeof option.label === "string" && option.label.trim().length > 0 && option.label.length <= 80, path + " has an invalid option.");
      assert(!values.has(option.value), path + " has duplicate option values.");
      values.add(option.value);
    }
  } else {
    assert(field.options === undefined || field.options.length === 0, path + " cannot define options for this field type.");
  }
  if (field.type === "rating") assert(field.display.ratingScale === 5 && field.validation.min === 1 && field.validation.max === 5, path + " must use a 1–5 rating scale.");
  if (field.type === "date") assert(field.validation.format === "iso_date", path + " must use ISO date validation.");
  if (field.type === "number") assert(field.validation.format === "integer", path + " must use integer validation.");
}

export function validateUniversalFormLibraryDefinition(form) {
  assert(isRecord(form), "form must be an object.");
  for (const key of Object.keys(form)) assert(FORM_KEYS.has(key), "unsupported form property " + key + ".");
  assert(form.contractVersion === "1.0.0", "only contract version 1.0.0 is supported.");
  assert(typeof form.formId === "string" && FORM_ID.test(form.formId), "formId is invalid.");
  assert(typeof form.formVersion === "string" && /^\d+\.\d+\.\d+$/.test(form.formVersion), "formVersion must be semantic version text.");
  assert(typeof form.title === "string" && form.title.trim().length >= 2 && form.title.length <= 80, "title is invalid.");
  assert(typeof form.description === "string" && form.description.length <= 300, "description is invalid.");
  assert(CATEGORIES.has(form.category), "category is invalid.");
  assert(form.disclosureNotice == null || (typeof form.disclosureNotice === "string" && form.disclosureNotice.length <= 240), "disclosureNotice is invalid.");
  assert(isRecord(form.visualTheme), "visualTheme is required.");
  assert(form.visualTheme.surface === "#FAF8F5" && form.visualTheme.cardSurface === "#FFFFFF" && form.visualTheme.accentPrimary === "#6366F1" && form.visualTheme.accentSoft === "#EDE9FE", "visualTheme must use the approved DIMW tokens.");
  assert(Array.isArray(form.fields) && form.fields.length >= 1 && form.fields.length <= 12, "fields must contain 1–12 active fields.");
  assert(Array.isArray(form.approvedFieldPool) && form.approvedFieldPool.length >= form.fields.length && form.approvedFieldPool.length <= 15, "approvedFieldPool is invalid.");
  const pool = new Map();
  for (const [index, field] of form.approvedFieldPool.entries()) {
    validateField(field, "approvedFieldPool[" + index + "]");
    assert(!pool.has(field.fieldId), "approvedFieldPool contains duplicate field IDs.");
    pool.set(field.fieldId, field);
  }
  const active = new Set();
  for (const [index, field] of form.fields.entries()) {
    validateField(field, "fields[" + index + "]");
    assert(!active.has(field.fieldId), "active fields contain duplicate field IDs.");
    active.add(field.fieldId);
    const approved = pool.get(field.fieldId);
    assert(approved && approved.type === field.type, "active fields must come from this form's approved pool.");
  }
  const policy = form.editingPolicy;
  assert(isRecord(policy), "editingPolicy is required.");
  for (const key of ["allowTitleEdit","allowDescriptionEdit","allowSubmitLabelEdit","allowFieldReorder","allowAddFromPool","allowRemoveFields"]) assert(typeof policy[key] === "boolean", "editingPolicy." + key + " must be boolean.");
  assert(Number.isInteger(policy.minimumActiveFields) && policy.minimumActiveFields >= 1 && policy.minimumActiveFields <= form.fields.length, "minimumActiveFields is invalid.");
  assert(Array.isArray(policy.lockedFieldIds) && policy.lockedFieldIds.every(id => pool.has(id)), "lockedFieldIds must refer to approved fields.");
  for (const id of policy.lockedFieldIds) assert(active.has(id), "all locked fields must be active by default.");
  if (policy.conditionalContactRequirement) {
    const rule = policy.conditionalContactRequirement;
    assert(Array.isArray(rule.atLeastOneOf) && rule.atLeastOneOf.length >= 2 && rule.atLeastOneOf.every(id => pool.has(id) && active.has(id)), "conditional contact requirement is invalid.");
  }
  assert(typeof form.submitButtonLabel === "string" && form.submitButtonLabel.length >= 2 && form.submitButtonLabel.length <= 40, "submitButtonLabel is invalid.");
  assert(isRecord(form.submissionAdapter) && form.submissionAdapter.adapterId === "dimw.unified.submission" && form.submissionAdapter.adapterVersion === "1.0.0", "submissionAdapter is unsupported.");
  assert(isRecord(form.submissionAdapter.inboxRouting), "submissionAdapter.inboxRouting is required.");
  assert(["dual_write_compatible","structured_only"].includes(form.submissionAdapter.legacyFallbackMode), "legacyFallbackMode is invalid.");
  assert(isRecord(form.successMessage) && typeof form.successMessage.headline === "string" && typeof form.successMessage.body === "string", "successMessage is invalid.");
  return true;
}

function deepFreeze(value) {
  if (!value || typeof value !== "object" || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const child of Object.values(value)) deepFreeze(child);
  return value;
}

const definitions = [contactForm, customerFeedbackForm, quoteRequestForm, appointmentRequestForm, productInquiryForm, serviceRequestForm];
for (const definition of definitions) validateUniversalFormLibraryDefinition(definition);

export const UNIVERSAL_FORM_LIBRARY = Object.freeze(definitions.map(definition => deepFreeze(definition)));
const byId = new Map(UNIVERSAL_FORM_LIBRARY.map(definition => [definition.formId + "@" + definition.formVersion, definition]));

export function getUniversalFormLibraryDefinition(formId, formVersion = "1.0.0") {
  return byId.get(formId + "@" + formVersion) || null;
}

export function listUniversalFormLibraryDefinitions() {
  return [...UNIVERSAL_FORM_LIBRARY];
}
