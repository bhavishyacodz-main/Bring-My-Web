import { validateAgainstSchema, validateSchemaDefinition } from "./validate-json-schema.js";
import { validateProfessionalLayout, validateProfessionalLayoutCapability } from "../professional-editor/layout-contract.js";
import { validateSimpleEditorCollectionDescriptor, validateSimpleEditingManifest } from "./simple-editor-manifest.js";

const ROOT_KEYS = new Set(["site", "sections", "registration", "metadata"]);
const SAFE_ID = /^[a-z0-9_-]{1,40}$/;
const FORBIDDEN_TEXT = /<\s*\/?\s*(script|iframe|style|object|embed)\b/i;

function add(issues, path, code, message) {
  issues.push({ path, code, message });
}

function hasSchemaPath(schema, path) {
  const parts = path.split(".");
  let current = schema;
  for (const part of parts) {
    if (!current || current.type !== "object" || !current.properties || !Object.prototype.hasOwnProperty.call(current.properties, part)) return false;
    current = current.properties[part];
  }
  return true;
}

function inspectUnsafeValues(value, path, issues, active = new WeakSet()) {
  if (typeof value === "string") {
    if (FORBIDDEN_TEXT.test(value)) add(issues, path, "unsafe_markup", "HTML and executable markup are not allowed.");
    return;
  }
  if (!value || typeof value !== "object") return;
  if (active.has(value)) {
    add(issues, path, "circular_value", "Document values must be JSON-serializable.");
    return;
  }
  active.add(value);
  if (Array.isArray(value)) {
    value.forEach((item, index) => inspectUnsafeValues(item, path + "[" + index + "]", issues, active));
  } else {
    for (const [key, child] of Object.entries(value)) {
      const childPath = path + "." + key;
      if (/(assetId|AssetId)$/.test(key) && child !== "" && (typeof child !== "string" || !/^ast_[A-Za-z0-9_-]{4,64}$/.test(child))) {
        add(issues, childPath, "invalid_asset_reference", "Asset references must be opaque site asset IDs.");
      }
      if (typeof child === "string" && /^(https?:|data:|file:|\/\/)/i.test(child) && /(asset|image|photo|logo|favicon)/i.test(key)) {
        add(issues, childPath, "raw_asset_url", "Raw asset URLs and paths are not allowed.");
      }
      inspectUnsafeValues(child, childPath, issues, active);
    }
  }
  active.delete(value);
}

export function validatePackageManifest(manifest) {
  const issues = [];
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) return [{ path: "$manifest", code: "manifest_object_required", message: "Manifest must be an object." }];
  const required = ["packageId", "packageVersion", "documentSchemaVersion", "rendererCompatibility", "sections", "themeTokens", "assetPurposes", "registration", "manifestFormatVersion"];
  for (const key of required) if (!Object.prototype.hasOwnProperty.call(manifest, key)) add(issues, "$manifest." + key, "manifest_field_required", "Manifest field is required.");
  if (typeof manifest.packageId !== "string" || !/^[a-z0-9_]+$/.test(manifest.packageId)) add(issues, "$manifest.packageId", "invalid_package_id", "Package ID must be lowercase and stable.");
  if (manifest.ownerDashboard !== undefined) {
    const dashboard = manifest.ownerDashboard;
    const base = "$manifest.ownerDashboard";
    if (!dashboard || typeof dashboard !== "object" || Array.isArray(dashboard)) {
      add(issues, base, "owner_dashboard_contract_object_required", "Owner dashboard capability must be an object.");
    } else {
      for (const key of Object.keys(dashboard)) {
        if (!["contractVersion", "type", "title", "description", "messageFields", "filterFieldId", "filterAllLabel"].includes(key)) {
          add(issues, base + "." + key, "unknown_owner_dashboard_contract_field", "Unknown owner dashboard capability field.");
        }
      }
      if (dashboard.contractVersion !== 1) add(issues, base + ".contractVersion", "unsupported_owner_dashboard_contract_version", "Owner dashboard contract version must be 1.");
      if (dashboard.type !== "custom-enquiry") add(issues, base + ".type", "unsupported_owner_dashboard_type", "Owner dashboard type must be custom-enquiry.");
      const hasEnquiryForm = Array.isArray(manifest.sections) && manifest.sections.some((section) => section?.type === "enquiry_form");
      if (dashboard.type === "custom-enquiry" && !hasEnquiryForm) add(issues, base, "owner_dashboard_requires_enquiry_form", "A custom enquiry dashboard requires a registered website enquiry form.");
      if (typeof dashboard.title !== "string" || !dashboard.title.trim() || dashboard.title.length > 80) add(issues, base + ".title", "owner_dashboard_title_required", "Owner dashboard title must be non-empty text up to 80 characters.");
      if (typeof dashboard.description !== "string" || !dashboard.description.trim() || dashboard.description.length > 240) add(issues, base + ".description", "owner_dashboard_description_required", "Owner dashboard description must be non-empty text up to 240 characters.");
      const fieldIds = new Set();
      if (!Array.isArray(dashboard.messageFields) || dashboard.messageFields.length === 0 || dashboard.messageFields.length > 8) add(issues, base + ".messageFields", "owner_dashboard_message_fields_required", "Custom enquiry dashboards must declare 1 to 8 message fields.");
      for (const [index, field] of (Array.isArray(dashboard.messageFields) ? dashboard.messageFields : []).entries()) {
        const path = base + ".messageFields[" + index + "]";
        if (!field || typeof field !== "object" || Array.isArray(field)) { add(issues, path, "owner_dashboard_message_field_object_required", "Dashboard message field must be an object."); continue; }
        for (const key of Object.keys(field)) if (!["id", "label", "messageLabel", "multiline"].includes(key)) add(issues, path + "." + key, "unknown_owner_dashboard_message_field", "Unknown dashboard message field property.");
        if (typeof field.id !== "string" || !/^[a-z][a-z0-9_]{0,39}$/.test(field.id)) add(issues, path + ".id", "invalid_owner_dashboard_message_field_id", "Dashboard message field ID is invalid.");
        if (fieldIds.has(field.id)) add(issues, path + ".id", "duplicate_owner_dashboard_message_field_id", "Dashboard message field IDs must be unique.");
        fieldIds.add(field.id);
        if (typeof field.label !== "string" || !field.label.trim() || field.label.length > 80) add(issues, path + ".label", "owner_dashboard_message_field_label_required", "Dashboard message field label must be non-empty text up to 80 characters.");
        if (typeof field.messageLabel !== "string" || !field.messageLabel.trim() || field.messageLabel.length > 80) add(issues, path + ".messageLabel", "owner_dashboard_message_field_source_required", "Dashboard message field source label must be non-empty text up to 80 characters.");
        if (field.multiline !== undefined && typeof field.multiline !== "boolean") add(issues, path + ".multiline", "invalid_owner_dashboard_message_field_multiline", "Dashboard message field multiline must be boolean.");
      }
      if (dashboard.filterFieldId !== undefined && (typeof dashboard.filterFieldId !== "string" || !fieldIds.has(dashboard.filterFieldId))) add(issues, base + ".filterFieldId", "owner_dashboard_filter_field_unknown", "Dashboard filter field must reference a declared message field ID.");
      if (dashboard.filterAllLabel !== undefined && (typeof dashboard.filterAllLabel !== "string" || !dashboard.filterAllLabel.trim() || dashboard.filterAllLabel.length > 80)) {
        add(issues, base + ".filterAllLabel", "invalid_owner_dashboard_filter_all_label", "Dashboard filter all-label must be non-empty text up to 80 characters.");
      }
    }
  }

  const professional = manifest.professionalEditing;
  if (!professional || typeof professional !== "object" || Array.isArray(professional)) {
    add(issues, "$manifest.professionalEditing", "professional_editing_contract_required", "A versioned Professional Editing capability contract is required.");
  } else {
    const allowedRootKeys = new Set(["contractVersion", "capabilities", "layout"]);
    for (const key of Object.keys(professional)) if (!allowedRootKeys.has(key)) add(issues, "$manifest.professionalEditing." + key, "unknown_professional_editing_contract_field", "Unknown Professional Editing contract field.");
    if (professional.contractVersion !== 1) add(issues, "$manifest.professionalEditing.contractVersion", "unsupported_professional_editing_contract_version", "Professional Editing contract version must be 1.");
    if (Object.prototype.hasOwnProperty.call(professional, "layout")) {
      const layoutResult = validateProfessionalLayoutCapability(professional.layout);
      issues.push(...layoutResult.issues.map((item) => ({ ...item, path: "$manifest.professionalEditing.layout" + item.path.slice("$capability".length) })));
    }
    const capabilities = professional.capabilities;
    if (!capabilities || typeof capabilities !== "object" || Array.isArray(capabilities)) {
      add(issues, "$manifest.professionalEditing.capabilities", "professional_editing_capabilities_required", "Professional Editing capabilities must be an object.");
    } else {
      const expected = { sectionOrdering: true, sectionVisibility: true, elementSelection: true, elementGeometry: "read-only" };
      for (const key of Object.keys(capabilities)) if (!Object.prototype.hasOwnProperty.call(expected, key)) add(issues, "$manifest.professionalEditing.capabilities." + key, "unknown_professional_editing_capability", "This Professional Editing capability is not supported by contract version 1.");
      for (const [key, value] of Object.entries(expected)) {
        if (capabilities[key] !== value) add(issues, "$manifest.professionalEditing.capabilities." + key, "unsupported_professional_editing_capability", "Capability must match the safe version 1 contract.");
      }
    }
  }
  if (!Array.isArray(manifest.sections) || manifest.sections.length === 0) add(issues, "$manifest.sections", "sections_required", "Manifest must register at least one section.");
  const sectionTypes = new Set();
  for (const [index, section] of (Array.isArray(manifest.sections) ? manifest.sections : []).entries()) {
    const base = "$manifest.sections[" + index + "]";
    if (!section || typeof section !== "object" || Array.isArray(section)) { add(issues, base, "section_definition_required", "Section definition must be an object."); continue; }
    if (typeof section.type !== "string" || !/^[a-z][a-z0-9_]*$/.test(section.type)) add(issues, base + ".type", "invalid_section_type", "Section type must be a stable lowercase identifier.");
    if (sectionTypes.has(section.type)) add(issues, base + ".type", "duplicate_section_type", "Section type IDs must be unique.");
    sectionTypes.add(section.type);
    issues.push(...validateSchemaDefinition(section.propsSchema, base + ".propsSchema"));
    issues.push(...validateAgainstSchema(section.defaultProps, section.propsSchema, base + ".defaultProps"));
    const fieldIds = new Set();
    if (!Array.isArray(section.editor)) add(issues, base + ".editor", "editor_descriptors_required", "Editor descriptors must be an array.");
    if (typeof section.required !== "boolean") add(issues, base + ".required", "required_flag_missing", "Section required flag must be boolean.");
    if (section.singleton !== undefined && typeof section.singleton !== "boolean") add(issues, base + ".singleton", "invalid_singleton_flag", "Singleton must be boolean.");
    for (const [fieldIndex, field] of (Array.isArray(section.editor) ? section.editor : []).entries()) {
      const fieldPath = base + ".editor[" + fieldIndex + "]";
      if (!field || typeof field !== "object" || Array.isArray(field)) { add(issues, fieldPath, "editor_descriptor_required", "Editor descriptor must be an object."); continue; }
      if (typeof field.id !== "string" || !SAFE_ID.test(field.id)) add(issues, fieldPath + ".id", "invalid_editor_field_id", "Editor field ID is invalid.");
      if (fieldIds.has(field.id)) add(issues, fieldPath + ".id", "duplicate_editor_field_id", "Editor field IDs must be unique within a section.");
      fieldIds.add(field.id);
      if (!["text", "textarea", "number", "toggle", "select", "image-asset", "link", "theme-token", "collection", "multi-select"].includes(field.control)) add(issues, fieldPath + ".control", "unsupported_editor_control", "Editor control is not supported.");
      if (field.control === "collection") issues.push(...validateSimpleEditorCollectionDescriptor(field, section.propsSchema, fieldPath));
      else if (Object.prototype.hasOwnProperty.call(field, "collection")) add(issues, fieldPath + ".collection", "collection_definition_without_control", "Collection settings require the collection control.");
      if (typeof field.path !== "string" || !field.path.startsWith("props.")) add(issues, fieldPath + ".path", "invalid_editor_path", "Editor field must map to a props path.");
      else if (!hasSchemaPath(section.propsSchema, field.path.slice(6))) add(issues, fieldPath + ".path", "editor_path_not_in_schema", "Editor field path must exist in the section property schema.");
      else if (field.control === "multi-select") {
        const fieldSchema = field.path.slice(6).split(".").reduce((parent, part) => parent?.properties?.[part], section.propsSchema);
        if (fieldSchema?.type !== "array" || fieldSchema.items?.type !== "string") {
          add(issues, fieldPath + ".control", "multi_select_string_array_required", "Multi-select requires an array of string values.");
        }
      }
    }
  }
  issues.push(...validateSimpleEditingManifest(manifest));
  if (manifest.showcase !== undefined) {
    const showcase = manifest.showcase;
    const base = "$manifest.showcase";
    if (!showcase || typeof showcase !== "object" || Array.isArray(showcase)) {
      add(issues, base, "showcase_contract_object_required", "Showcase contract must be an object.");
    } else {
      for (const key of Object.keys(showcase)) if (!["contractVersion", "slides", "actions"].includes(key)) add(issues, base + "." + key, "unknown_showcase_contract_field", "Unknown showcase contract field.");
      if (showcase.contractVersion !== 1) add(issues, base + ".contractVersion", "unsupported_showcase_contract_version", "Showcase contract version must be 1.");
      const slideTypes = new Set();
      if (!Array.isArray(showcase.slides)) add(issues, base + ".slides", "showcase_slides_required", "Showcase slides must be an array.");
      for (const [index, slide] of (Array.isArray(showcase.slides) ? showcase.slides : []).entries()) {
        const path = base + ".slides[" + index + "]";
        if (!slide || typeof slide !== "object" || Array.isArray(slide)) { add(issues, path, "showcase_slide_object_required", "Showcase slide must be an object."); continue; }
        for (const key of Object.keys(slide)) if (!["sectionType", "label"].includes(key)) add(issues, path + "." + key, "unknown_showcase_slide_field", "Unknown showcase slide field.");
        if (typeof slide.sectionType !== "string" || !sectionTypes.has(slide.sectionType)) add(issues, path + ".sectionType", "showcase_section_not_registered", "Showcase slides must reference a section registered by this package.");
        if (slideTypes.has(slide.sectionType)) add(issues, path + ".sectionType", "duplicate_showcase_slide", "A section type may appear only once in the showcase contract.");
        slideTypes.add(slide.sectionType);
        if (slide.label !== undefined && (typeof slide.label !== "string" || !slide.label.trim() || slide.label.length > 40)) add(issues, path + ".label", "invalid_showcase_slide_label", "Showcase labels must be non-empty text up to 40 characters.");
      }
      if (showcase.actions !== undefined && !Array.isArray(showcase.actions)) add(issues, base + ".actions", "showcase_actions_array_required", "Showcase actions must be an array.");
      for (const [index, action] of (Array.isArray(showcase.actions) ? showcase.actions : []).entries()) {
        const path = base + ".actions[" + index + "]";
        if (!action || typeof action !== "object" || Array.isArray(action)) { add(issues, path, "showcase_action_object_required", "Showcase action must be an object."); continue; }
        for (const key of Object.keys(action)) if (!["type", "sectionType", "numberPath", "labelPath", "messagePath"].includes(key)) add(issues, path + "." + key, "unknown_showcase_action_field", "Unknown showcase action field.");
        if (action.type !== "whatsapp") add(issues, path + ".type", "unsupported_showcase_action", "Only the WhatsApp showcase action is supported by contract version 1.");
        const definition = manifest.sections.find((item) => item.type === action.sectionType);
        if (!definition) add(issues, path + ".sectionType", "showcase_action_section_not_registered", "Showcase actions must reference a registered package section.");
        for (const key of ["numberPath", "labelPath", "messagePath"]) {
          const value = action[key];
          if (key === "numberPath" && (typeof value !== "string" || !value.startsWith("props."))) add(issues, path + "." + key, "showcase_action_path_required", "WhatsApp number path must target a section props field.");
          else if (value !== undefined && (typeof value !== "string" || !value.startsWith("props.") || !definition || !hasSchemaPath(definition.propsSchema, value.slice(6)))) add(issues, path + "." + key, "showcase_action_path_not_in_schema", "Showcase action paths must exist in the referenced section schema.");
        }
      }
    }
  }

  const declaredLayout = manifest.professionalEditing?.layout;
  if (declaredLayout && Array.isArray(manifest.sections)) {
    const capabilityResult = validateProfessionalLayoutCapability(declaredLayout);
    if (capabilityResult.ok) {
      for (const target of capabilityResult.capability.elementTargets) {
        const registered = manifest.sections.some((definition) =>
          definition && definition.propsSchema && hasSchemaPath(definition.propsSchema, target.slice(6))
        );
        if (!registered) add(issues, "$manifest.professionalEditing.layout.elementTargets", "layout_target_not_in_package_schema", "Every layout target must exist in at least one registered section property schema.");
      }
    }
  }

  return issues;
}

export function validateSiteDocument(document, manifest, options = {}) {
  const issues = [];
  const manifestIssues = validatePackageManifest(manifest);
  if (manifestIssues.length) return manifestIssues;
  if (!document || typeof document !== "object" || Array.isArray(document)) return [{ path: "$", code: "document_object_required", message: "Site document must be an object." }];
  for (const key of Object.keys(document)) if (!ROOT_KEYS.has(key)) add(issues, "$." + key, "unknown_root_property", "Unknown document root property.");
  for (const key of ["site", "sections", "registration"]) if (!Object.prototype.hasOwnProperty.call(document, key)) add(issues, "$." + key, "root_field_required", "Document field is required.");
  if (document.site && (typeof document.site !== "object" || Array.isArray(document.site))) add(issues, "$.site", "site_object_required", "Site metadata must be an object.");
  if (document.sections !== undefined && !Array.isArray(document.sections)) add(issues, "$.sections", "sections_array_required", "Sections must be an array.");
  const definitions = new Map(manifest.sections.map((section) => [section.type, section]));
  const ids = new Set();
  const seenTypes = new Set();
  for (const [index, section] of (Array.isArray(document.sections) ? document.sections : []).entries()) {
    const path = "$.sections[" + index + "]";
    if (!section || typeof section !== "object" || Array.isArray(section)) { add(issues, path, "section_object_required", "Section must be an object."); continue; }
    for (const key of Object.keys(section)) if (!["id", "type", "props", "enabled", "layout"].includes(key)) add(issues, path + "." + key, "unknown_section_property", "Unknown section property.");
    if (typeof section.id !== "string" || !SAFE_ID.test(section.id)) add(issues, path + ".id", "invalid_section_id", "Section ID is invalid.");
    if (ids.has(section.id)) add(issues, path + ".id", "duplicate_section_id", "Section IDs must be unique.");
    ids.add(section.id);
    const definition = definitions.get(section.type);
    if (seenTypes.has(section.type) && definition && definition.singleton !== false) add(issues, path + ".type", "duplicate_singleton_section", "This package section may appear only once.");
    seenTypes.add(section.type);
    if (!definition) { add(issues, path + ".type", "unknown_section_type", "Section type is not registered in this package."); continue; }
    if (section.enabled !== undefined && typeof section.enabled !== "boolean") add(issues, path + ".enabled", "invalid_enabled_flag", "Enabled must be a boolean.");
    issues.push(...validateAgainstSchema(section.props, definition.propsSchema, path + ".props"));
    if (Object.prototype.hasOwnProperty.call(section, "layout")) {
      const packageLayout = manifest.professionalEditing?.layout;
      if (!packageLayout) {
        add(issues, path + ".layout", "layout_capability_required", "This package has not enabled Professional layout editing.");
      } else {
        const sectionTargets = packageLayout.elementTargets.filter((target) =>
          typeof target === "string" && target.startsWith("props.") && hasSchemaPath(definition.propsSchema, target.slice(6))
        );
        const sectionCapability = {
          ...packageLayout,
          elementTargets: sectionTargets,
          responsiveFields: sectionTargets.length
            ? packageLayout.responsiveFields
            : packageLayout.responsiveFields.filter((field) => field !== "elements")
        };
        const layoutResult = validateProfessionalLayout(section.layout, sectionCapability);
        issues.push(...layoutResult.issues.map((item) => ({
          ...item,
          path: path + ".layout" + item.path.slice("$layout".length)
        })));
      }
    }
    for (const [collectionName, collectionSchema] of Object.entries(definition.propsSchema?.properties || {})) {
      if (collectionSchema?.type !== "array" || collectionSchema.items?.type !== "object" || !collectionSchema.items.properties?.id) continue;
      const collection = section.props?.[collectionName];
      if (!Array.isArray(collection)) continue;
      const itemIds = new Set();
      collection.forEach((item, itemIndex) => {
        const itemPath = path + ".props." + collectionName + "[" + itemIndex + "].id";
        if (!item || typeof item !== "object" || Array.isArray(item)) return;
        if (typeof item.id !== "string" || !SAFE_ID.test(item.id)) add(issues, itemPath, "invalid_collection_item_id", "Collection item IDs must be stable lowercase identifiers.");
        if (itemIds.has(item.id)) add(issues, itemPath, "duplicate_collection_item_id", "Collection item IDs must be unique within their collection.");
        itemIds.add(item.id);
      });
    }
    inspectUnsafeValues(section.props, path + ".props", issues);
  }
  if (document.registration !== undefined && (!document.registration || typeof document.registration !== "object" || Array.isArray(document.registration))) add(issues, "$.registration", "registration_object_required", "Registration schema must be an object.");
  if (options.publish === true) {
    const contentRequirements = { services: ["items"], gallery: ["images"], testimonials: ["items"] };
    for (const section of (Array.isArray(document.sections) ? document.sections : [])) {
      if (!section || typeof section !== "object" || Array.isArray(section) || section.enabled === false) continue;
      const requiredCollections = contentRequirements[section.type] || [];
      for (const key of requiredCollections) {
        if (!Array.isArray(section.props?.[key]) || section.props[key].length === 0) {
          add(issues, "$.sections." + section.id + ".props." + key, "section_content_required", "Add at least one item before publishing this section, or hide the optional section.");
        }
      }
    }
  }
  if (options.publish === true) {
    for (const definition of manifest.sections) {
      if (definition.required === true && !((Array.isArray(document.sections) ? document.sections : []).some((section) => section && typeof section === "object" && section.type === definition.type && section.enabled !== false))) {
        add(issues, "$.sections", "required_section_missing", "A required package section is missing or disabled: " + definition.type + ".");
      }
    }
  }
  if (document.metadata !== undefined && (!document.metadata || typeof document.metadata !== "object" || Array.isArray(document.metadata))) add(issues, "$.metadata", "metadata_object_required", "Metadata must be an object.");
  if (options.publish === true) {
    for (const section of (Array.isArray(document.sections) ? document.sections : [])) {
      if (!section || typeof section !== "object" || Array.isArray(section)) continue;
      const definition = definitions.get(section.type);
      if (definition && definition.required && section.enabled === false) add(issues, "$.sections." + section.id, "required_section_disabled", "Required package section cannot be disabled.");
    }
  }
  return issues;
}
