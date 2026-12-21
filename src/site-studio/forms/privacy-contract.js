const ROOT_KEYS = new Set([
  "contract", "contractVersion", "noticeVersion", "dataFiduciary",
  "privacyPolicyUrl", "rightsInstructions", "recipientCategories",
  "purposes", "fieldPurposeMap", "intendedAudience", "highRiskProcessing",
  "ownerReviewedProcessingGrounds", "ownerApprovedAt"
]);
const FIDUCIARY_KEYS = new Set(["name", "contactEmail", "grievanceEmail"]);
const PURPOSE_KEYS = new Set([
  "purposeId", "title", "description", "kind", "processingGround",
  "otherGroundReviewNote", "retention"
]);
const RETENTION_KEYS = new Set(["anchor", "days"]);
const PURPOSE_KINDS = new Set(["service", "marketing"]);
const PROCESSING_GROUNDS = new Set(["consent", "other-reviewed"]);
const RETENTION_ANCHORS = new Set(["submitted_at", "closed_at", "last_interaction_at"]);
const IDENTIFIER = /^[a-z][a-z0-9_]{1,59}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
function issue(issues, path, code, message) {
  issues.push({ path, code, message });
}
function checkKeys(value, allowed, path, issues) {
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) issue(issues, path + "." + key, "unknown_property", "Unknown property is not allowed.");
  }
}
function validText(value, max) {
  return typeof value === "string" && value.trim().length > 0 && value.length <= max;
}
function validHttpsUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}

/**
 * Validates owner-supplied privacy configuration against the exact active form.
 * This is a product-data contract, not a legal assessment or legal-basis selector.
 */
export function validateSitePrivacyConfig(config, form) {
  const issues = [];
  if (!isRecord(config)) return [{ path: "$privacy", code: "config_required", message: "A reviewed privacy configuration is required." }];
  checkKeys(config, ROOT_KEYS, "$privacy", issues);
  if (config.contract !== "dimw.site-privacy") issue(issues, "$privacy.contract", "invalid_contract", "Unsupported privacy contract.");
  if (config.contractVersion !== "1.0.0") issue(issues, "$privacy.contractVersion", "invalid_contract_version", "Only privacy contract version 1.0.0 is supported.");
  if (!validText(config.noticeVersion, 40) || !/^\d+\.\d+\.\d+$/.test(config.noticeVersion || "")) issue(issues, "$privacy.noticeVersion", "invalid_notice_version", "Notice version must use semantic version format.");

  const fiduciary = config.dataFiduciary;
  if (!isRecord(fiduciary)) {
    issue(issues, "$privacy.dataFiduciary", "fiduciary_required", "Verified responsible-entity details are required.");
  } else {
    checkKeys(fiduciary, FIDUCIARY_KEYS, "$privacy.dataFiduciary", issues);
    if (!validText(fiduciary.name, 160)) issue(issues, "$privacy.dataFiduciary.name", "fiduciary_name_required", "Enter the verified responsible entity name.");
    for (const key of ["contactEmail", "grievanceEmail"]) {
      if (typeof fiduciary[key] !== "string" || fiduciary[key].length > 254 || !EMAIL.test(fiduciary[key])) {
        issue(issues, "$privacy.dataFiduciary." + key, "valid_contact_required", "A working contact email is required.");
      }
    }
  }

  if (!validHttpsUrl(config.privacyPolicyUrl)) issue(issues, "$privacy.privacyPolicyUrl", "https_policy_url_required", "A valid HTTPS privacy-policy URL is required.");
  if (!validText(config.rightsInstructions, 1000)) issue(issues, "$privacy.rightsInstructions", "rights_route_required", "Explain how visitors can exercise privacy rights or raise a grievance.");
  if (!Array.isArray(config.recipientCategories) || config.recipientCategories.length < 1 || config.recipientCategories.length > 12 ||
      config.recipientCategories.some(item => !validText(item, 160))) {
    issue(issues, "$privacy.recipientCategories", "recipient_disclosure_required", "List the actual recipient and service-provider categories.");
  }
  if (config.intendedAudience !== "adults") issue(issues, "$privacy.intendedAudience", "audience_not_supported", "This v1 form flow is limited to adult audiences.");
  if (config.highRiskProcessing !== false) issue(issues, "$privacy.highRiskProcessing", "high_risk_processing_blocked", "High-risk personal-data collection is not supported by this v1 form flow.");
  if (config.ownerReviewedProcessingGrounds !== true) issue(issues, "$privacy.ownerReviewedProcessingGrounds", "ground_review_required", "The site owner must confirm that each processing ground has been reviewed.");
  if (typeof config.ownerApprovedAt !== "string" || !Number.isFinite(Date.parse(config.ownerApprovedAt))) {
    issue(issues, "$privacy.ownerApprovedAt", "owner_approval_required", "An owner approval timestamp is required.");
  }

  if (!Array.isArray(config.purposes) || config.purposes.length < 1 || config.purposes.length > 8) {
    issue(issues, "$privacy.purposes", "purpose_list_required", "Declare between 1 and 8 specific processing purposes.");
  }
  const purposes = new Map();
  for (const [index, purpose] of (Array.isArray(config.purposes) ? config.purposes : []).entries()) {
    const path = "$privacy.purposes[" + index + "]";
    if (!isRecord(purpose)) {
      issue(issues, path, "purpose_object_required", "Each purpose must be an object.");
      continue;
    }
    checkKeys(purpose, PURPOSE_KEYS, path, issues);
    if (typeof purpose.purposeId !== "string" || !IDENTIFIER.test(purpose.purposeId)) issue(issues, path + ".purposeId", "invalid_purpose_id", "Purpose ID must be a stable identifier.");
    if (purposes.has(purpose.purposeId)) issue(issues, path + ".purposeId", "duplicate_purpose_id", "Purpose IDs must be unique.");
    purposes.set(purpose.purposeId, purpose);
    if (!validText(purpose.title, 100)) issue(issues, path + ".title", "purpose_title_required", "A plain-language purpose title is required.");
    if (!validText(purpose.description, 400)) issue(issues, path + ".description", "purpose_description_required", "Explain the specific purpose in plain language.");
    if (!PURPOSE_KINDS.has(purpose.kind)) issue(issues, path + ".kind", "invalid_purpose_kind", "Purpose kind must be service or marketing.");
    if (!PROCESSING_GROUNDS.has(purpose.processingGround)) issue(issues, path + ".processingGround", "ground_review_required", "Select consent or record that another ground has been reviewed.");
    if (purpose.processingGround === "other-reviewed" && !validText(purpose.otherGroundReviewNote, 500)) {
      issue(issues, path + ".otherGroundReviewNote", "other_ground_note_required", "Record the owner/legal review note for the non-consent ground.");
    }
    if (purpose.kind === "marketing" && purpose.processingGround !== "consent") {
      issue(issues, path + ".processingGround", "marketing_consent_required", "Optional marketing must use a separate affirmative consent choice in this v1.");
    }
    const retention = purpose.retention;
    if (!isRecord(retention)) {
      issue(issues, path + ".retention", "retention_required", "A purpose-specific retention rule is required.");
    } else {
      checkKeys(retention, RETENTION_KEYS, path + ".retention", issues);
      if (!RETENTION_ANCHORS.has(retention.anchor)) issue(issues, path + ".retention.anchor", "invalid_retention_anchor", "Choose a supported retention start event.");
      if (!Number.isInteger(retention.days) || retention.days < 1 || retention.days > 3650) {
        issue(issues, path + ".retention.days", "invalid_retention_period", "Choose a finite, owner-reviewed period between 1 and 3650 days.");
      }
    }
  }

  if (!isRecord(config.fieldPurposeMap)) {
    issue(issues, "$privacy.fieldPurposeMap", "field_purpose_map_required", "Every active form field must be mapped to a declared purpose.");
  } else {
    for (const key of Object.keys(config.fieldPurposeMap)) {
      if (!purposes.has(config.fieldPurposeMap[key])) issue(issues, "$privacy.fieldPurposeMap." + key, "unknown_purpose", "Field mappings must reference a declared purpose.");
    }
    const fields = Array.isArray(form?.fields) ? form.fields : [];
    const activeFieldIds = new Set(fields.map(field => field.fieldId));
    for (const field of fields) {
      const purposeId = config.fieldPurposeMap[field.fieldId];
      if (!purposeId) issue(issues, "$privacy.fieldPurposeMap." + field.fieldId, "field_purpose_missing", "Every active field needs a stated purpose.");
      else if (purposes.get(purposeId)?.kind === "marketing") {
        issue(issues, "$privacy.fieldPurposeMap." + field.fieldId, "marketing_cannot_gate_form", "Marketing must not be a condition of submitting this form.");
      }
    }
    for (const fieldId of Object.keys(config.fieldPurposeMap)) {
      if (!activeFieldIds.has(fieldId)) issue(issues, "$privacy.fieldPurposeMap." + fieldId, "inactive_field_mapping", "Remove mappings for fields that are not active in this form version.");
    }
  }
  return issues;
}


/** Resolve the immutable published privacy snapshot for one exact form version. */
export function resolveFormPrivacyConfig(configurations, form) {
  if (!isRecord(configurations) || !form?.formId || !form?.formVersion) return null;
  const key = form.formId + "@" + form.formVersion;
  if (isRecord(configurations[key])) return configurations[key];
  return configurations.contract === "dimw.site-privacy" ? configurations : null;
}

export function buildFormPrivacyNotice(config, form) {
  const issues = validateSitePrivacyConfig(config, form);
  if (issues.length) {
    const error = new TypeError("The published form has no valid, owner-approved privacy notice.");
    error.issues = issues;
    throw error;
  }
  const purposes = config.purposes.map(purpose => ({
    purposeId: purpose.purposeId,
    title: purpose.title,
    description: purpose.description,
    kind: purpose.kind,
    requiresConsent: purpose.processingGround === "consent",
    retention: {
      anchor: purpose.retention.anchor,
      days: purpose.retention.days
    }
  }));
  const fields = [...form.fields]
    .sort((a, b) => a.display.order - b.display.order)
    .map(field => ({
      fieldId: field.fieldId,
      label: field.label,
      required: Boolean(field.required),
      purposeId: config.fieldPurposeMap[field.fieldId],
      purposeTitle: config.purposes.find(item => item.purposeId === config.fieldPurposeMap[field.fieldId]).title
    }));
  return Object.freeze({
    noticeVersion: config.noticeVersion,
    responsibleEntity: config.dataFiduciary.name,
    contactEmail: config.dataFiduciary.contactEmail,
    grievanceEmail: config.dataFiduciary.grievanceEmail,
    privacyPolicyUrl: config.privacyPolicyUrl,
    rightsInstructions: config.rightsInstructions,
    recipientCategories: [...config.recipientCategories],
    purposes,
    fields,
    approvedAt: config.ownerApprovedAt
  });
}

/** Consent decisions are returned separately from service processing; marketing is always optional. */
export function validateFormPrivacyChoices(config, choices = {}) {
  const issues = [];
  if (!isRecord(choices)) return [{ path: "$choices", code: "choices_object_required", message: "Privacy choices must be an object." }];
  const known = new Map((config?.purposes || []).map(purpose => [purpose.purposeId, purpose]));
  for (const purposeId of Object.keys(choices)) {
    const purpose = known.get(purposeId);
    if (!purpose || purpose.processingGround !== "consent") {
      issue(issues, "$choices." + purposeId, "unexpected_consent_choice", "A consent choice was supplied for an undeclared or non-consent purpose.");
    } else if (typeof choices[purposeId] !== "boolean") {
      issue(issues, "$choices." + purposeId, "invalid_consent_choice", "Consent choices must be true or false.");
    }
  }
  for (const purpose of known.values()) {
    if (purpose.processingGround === "consent" && purpose.kind === "service" && choices[purpose.purposeId] !== true) {
      issue(issues, "$choices." + purpose.purposeId, "required_consent_missing", "The required consent choice has not been given.");
    }
    if (purpose.kind === "marketing" && choices[purpose.purposeId] !== undefined && typeof choices[purpose.purposeId] !== "boolean") {
      issue(issues, "$choices." + purpose.purposeId, "invalid_marketing_choice", "Marketing must remain a separate optional choice.");
    }
  }
  return issues;
}
