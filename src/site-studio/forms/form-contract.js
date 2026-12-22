const ROOT_KEYS = new Set(["contract", "contractVersion", "formId", "formVersion", "categoryId", "title", "description", "tier", "lifecycle", "submission", "fields", "layouts", "requirements", "preview"]);
const SUBMISSION_KEYS = new Set(["adapter", "mode"]);
const FIELD_KEYS = new Set(["id", "type", "label", "required", "placeholder", "constraints", "mapping", "options"]);
const CONSTRAINT_KEYS = new Set(["minLength", "maxLength"]);
const LAYOUT_KEYS = new Set(["layoutId", "layoutVersion", "tier"]);
const REQUIREMENT_KEYS = new Set(["fieldTypes", "submissionAdapters", "themeAdapter"]);
const PREVIEW_KEYS = new Set(["fixtureId"]);
const FIELD_TYPES = new Set(["text", "email", "tel", "textarea", "select", "radio", "checkbox"]);
const MAPPINGS = new Set(["sender_name", "sender_email", "sender_phone", "message"]);
const TIERS = new Set(["free", "premium"]);
const LIFECYCLES = new Set(["draft", "active", "retired"]);
const ID = /^[a-z][a-z0-9_]{0,39}$/;
const SLUG = /^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/;

function issue(issues, path, code, message) {
  issues.push({ path, code, message });
}

function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function checkKeys(value, allowed, path, issues) {
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) issue(issues, path + "." + key, "unknown_property", "Unknown property is not allowed.");
  }
}

function checkText(value, path, issues, { min = 1, max = 160 } = {}) {
  if (typeof value !== "string" || value.trim().length < min || value.length > max) {
    issue(issues, path, "invalid_text", "Expected non-empty plain text within the allowed length.");
    return false;
  }
  if (/<\s*\/?\s*(script|iframe|style|object|embed)\b/i.test(value)) {
    issue(issues, path, "unsafe_markup", "Markup is not allowed in form definitions.");
    return false;
  }
  return true;
}

export function validateUniversalFormDefinition(definition) {
  const issues = [];
  if (!isRecord(definition)) {
    return [{ path: "$form", code: "form_object_required", message: "A form definition must be an object." }];
  }
  checkKeys(definition, ROOT_KEYS, "$form", issues);
  if (definition.contract !== "dimw.form") issue(issues, "$form.contract", "unsupported_form_contract", "Contract must be dimw.form.");
  if (definition.contractVersion !== 1) issue(issues, "$form.contractVersion", "unsupported_contract_version", "Only form contract version 1 is supported.");
  if (typeof definition.formId !== "string" || !SLUG.test(definition.formId) || definition.formId.length > 80) issue(issues, "$form.formId", "invalid_form_id", "Form ID must be a stable lowercase identifier.");
  if (!Number.isInteger(definition.formVersion) || definition.formVersion < 1) issue(issues, "$form.formVersion", "invalid_form_version", "Form version must be a positive integer.");
  if (typeof definition.categoryId !== "string" || !SLUG.test(definition.categoryId) || definition.categoryId.length > 60) issue(issues, "$form.categoryId", "invalid_category_id", "Category ID must be a stable lowercase identifier.");
  checkText(definition.title, "$form.title", issues, { max: 100 });
  checkText(definition.description, "$form.description", issues, { min: 0, max: 240 });
  if (!TIERS.has(definition.tier)) issue(issues, "$form.tier", "invalid_tier", "Tier must be free or premium.");
  if (!LIFECYCLES.has(definition.lifecycle)) issue(issues, "$form.lifecycle", "invalid_lifecycle", "Lifecycle must be draft, active or retired.");

  const submission = definition.submission;
  if (!isRecord(submission)) {
    issue(issues, "$form.submission", "submission_object_required", "Submission configuration must be an object.");
  } else {
    checkKeys(submission, SUBMISSION_KEYS, "$form.submission", issues);
    if (!["legacy-enquiry-v1", "none"].includes(submission.adapter)) issue(issues, "$form.submission.adapter", "unsupported_submission_adapter", "Submission adapter is not registered in contract v1.");
    if (!["mapped-enquiry", "preview-only"].includes(submission.mode)) issue(issues, "$form.submission.mode", "invalid_submission_mode", "Submission mode must be mapped-enquiry or preview-only.");
    if (submission.mode === "mapped-enquiry" && submission.adapter !== "legacy-enquiry-v1") issue(issues, "$form.submission", "adapter_mode_mismatch", "Mapped enquiry requires the legacy enquiry adapter.");
  }

  if (!Array.isArray(definition.fields) || definition.fields.length < 1 || definition.fields.length > 30) {
    issue(issues, "$form.fields", "invalid_fields", "A form must contain between 1 and 30 fields.");
  }
  const fieldIds = new Set();
  const mappings = new Set();
  for (const [index, field] of (Array.isArray(definition.fields) ? definition.fields : []).entries()) {
    const path = "$form.fields[" + index + "]";
    if (!isRecord(field)) {
      issue(issues, path, "field_object_required", "Each field must be an object.");
      continue;
    }
    checkKeys(field, FIELD_KEYS, path, issues);
    if (typeof field.id !== "string" || !ID.test(field.id)) issue(issues, path + ".id", "invalid_field_id", "Field ID must be a lowercase identifier.");
    if (fieldIds.has(field.id)) issue(issues, path + ".id", "duplicate_field_id", "Field IDs must be unique.");
    fieldIds.add(field.id);
    if (!FIELD_TYPES.has(field.type)) issue(issues, path + ".type", "unsupported_field_type", "Field type is not registered in contract v1.");
    checkText(field.label, path + ".label", issues, { max: 80 });
    if (typeof field.required !== "boolean") issue(issues, path + ".required", "required_flag_required", "Field required must be a boolean.");
    if (field.placeholder !== undefined) checkText(field.placeholder, path + ".placeholder", issues, { min: 0, max: 120 });
    if (field.constraints !== undefined) {
      if (!isRecord(field.constraints)) {
        issue(issues, path + ".constraints", "constraints_object_required", "Constraints must be an object.");
      } else {
        checkKeys(field.constraints, CONSTRAINT_KEYS, path + ".constraints", issues);
        for (const key of Object.keys(field.constraints)) {
          const value = field.constraints[key];
          if (!Number.isInteger(value) || value < 0 || value > 5000) issue(issues, path + ".constraints." + key, "invalid_constraint", "Text constraints must be integers between 0 and 5000.");
        }
        if (field.constraints.minLength !== undefined && field.constraints.maxLength !== undefined && field.constraints.minLength > field.constraints.maxLength) {
          issue(issues, path + ".constraints", "invalid_constraint_range", "minLength cannot exceed maxLength.");
        }
      }
    }
    if (field.mapping !== undefined) {
      if (!MAPPINGS.has(field.mapping)) issue(issues, path + ".mapping", "unsupported_field_mapping", "Field mapping is not supported by the legacy enquiry adapter.");
      if (mappings.has(field.mapping)) issue(issues, path + ".mapping", "duplicate_field_mapping", "Each legacy payload key can be mapped only once.");
      mappings.add(field.mapping);
    }
    if (["select", "radio"].includes(field.type)) {
      if (!Array.isArray(field.options) || field.options.length < 1 || field.options.length > 20) {
        issue(issues, path + ".options", "field_options_required", "Select and radio fields require 1 to 20 options.");
      } else {
        const optionValues = new Set();
        field.options.forEach((option, optionIndex) => {
          const optionPath = path + ".options[" + optionIndex + "]";
          if (!isRecord(option) || Object.keys(option).some((key) => !["value", "label"].includes(key))) {
            issue(issues, optionPath, "invalid_field_option", "Each option must contain only value and label.");
            return;
          }
          checkText(option.value, optionPath + ".value", issues, { max: 80 });
          checkText(option.label, optionPath + ".label", issues, { max: 80 });
          if (optionValues.has(option.value)) issue(issues, optionPath + ".value", "duplicate_option_value", "Option values must be unique.");
          optionValues.add(option.value);
        });
      }
    } else if (field.options !== undefined) {
      issue(issues, path + ".options", "unexpected_field_options", "Only select and radio fields may define options.");
    }
    if (field.type === "email" && field.mapping !== undefined && field.mapping !== "sender_email") issue(issues, path + ".mapping", "field_mapping_type_mismatch", "Email fields can only map to sender_email.");
    if (field.type === "tel" && field.mapping !== undefined && field.mapping !== "sender_phone") issue(issues, path + ".mapping", "field_mapping_type_mismatch", "Telephone fields can only map to sender_phone.");
  }

  if (submission?.mode === "mapped-enquiry") {
    const mappedFields = (Array.isArray(definition.fields) ? definition.fields : []).filter((field) => field && field.mapping);
    const requiredMappings = new Set(["sender_name", "message"]);
    for (const key of requiredMappings) if (!mappedFields.some((field) => field.mapping === key)) issue(issues, "$form.fields", "required_submission_mapping_missing", "Live enquiry forms must map both sender_name and message.");
    for (const field of (Array.isArray(definition.fields) ? definition.fields : [])) {
      if (field && !field.mapping) issue(issues, "$form.fields", "unmapped_live_field", "Every live form field must map to a supported enquiry payload key.");
    }
  }

  if (!Array.isArray(definition.layouts) || definition.layouts.length < 1 || definition.layouts.length > 8) {
    issue(issues, "$form.layouts", "invalid_layouts", "A form must declare between 1 and 8 layouts.");
  }
  const layoutIds = new Set();
  for (const [index, layout] of (Array.isArray(definition.layouts) ? definition.layouts : []).entries()) {
    const path = "$form.layouts[" + index + "]";
    if (!isRecord(layout)) {
      issue(issues, path, "layout_object_required", "Each layout must be an object.");
      continue;
    }
    checkKeys(layout, LAYOUT_KEYS, path, issues);
    if (typeof layout.layoutId !== "string" || !SLUG.test(layout.layoutId) || layout.layoutId.length > 80) issue(issues, path + ".layoutId", "invalid_layout_id", "Layout ID must be a stable lowercase identifier.");
    if (!Number.isInteger(layout.layoutVersion) || layout.layoutVersion < 1) issue(issues, path + ".layoutVersion", "invalid_layout_version", "Layout version must be a positive integer.");
    if (!TIERS.has(layout.tier)) issue(issues, path + ".tier", "invalid_layout_tier", "Layout tier must be free or premium.");
    const key = layout.layoutId + "@" + layout.layoutVersion;
    if (layoutIds.has(key)) issue(issues, path, "duplicate_layout_version", "Layout ID and version pairs must be unique.");
    layoutIds.add(key);
  }

  const requirements = definition.requirements;
  if (!isRecord(requirements)) {
    issue(issues, "$form.requirements", "requirements_object_required", "Requirements must be an object.");
  } else {
    checkKeys(requirements, REQUIREMENT_KEYS, "$form.requirements", issues);
    for (const key of ["fieldTypes", "submissionAdapters"]) {
      if (!Array.isArray(requirements[key]) || requirements[key].length === 0 || requirements[key].some((item) => typeof item !== "string")) {
        issue(issues, "$form.requirements." + key, "invalid_requirement_list", "Requirement must be a non-empty string list.");
      }
    }
    if (typeof requirements.themeAdapter !== "string" || !SLUG.test(requirements.themeAdapter)) issue(issues, "$form.requirements.themeAdapter", "invalid_theme_adapter", "Theme adapter ID is invalid.");
    const declaredTypes = new Set((definition.fields || []).map((field) => field?.type));
    for (const type of declaredTypes) if (!requirements.fieldTypes?.includes(type)) issue(issues, "$form.requirements.fieldTypes", "field_requirement_missing", "Every field type must be declared as a requirement.");
    if (submission?.adapter && !requirements.submissionAdapters?.includes(submission.adapter)) issue(issues, "$form.requirements.submissionAdapters", "submission_requirement_missing", "The submission adapter must be declared as a requirement.");
  }

  const preview = definition.preview;
  if (!isRecord(preview)) {
    issue(issues, "$form.preview", "preview_object_required", "Preview configuration is required.");
  } else {
    checkKeys(preview, PREVIEW_KEYS, "$form.preview", issues);
    if (typeof preview.fixtureId !== "string" || !SLUG.test(preview.fixtureId)) issue(issues, "$form.preview.fixtureId", "invalid_preview_fixture", "Preview fixture ID is invalid.");
  }
  return issues;
}
