const FORBIDDEN_PATH_PARTS = new Set(["__proto__", "prototype", "constructor"]);
const ITEM_CONTROLS = new Set(["text", "textarea", "number", "toggle", "select", "image-asset"]);

function schemaAtPath(schema, path) {
  const parts = String(path || "").split(".");
  let current = schema;
  for (const part of parts) {
    if (!part || FORBIDDEN_PATH_PARTS.has(part) || current?.type !== "object" || !current.properties || !Object.prototype.hasOwnProperty.call(current.properties, part)) return null;
    current = current.properties[part];
  }
  return current;
}

export function validateSimpleEditorCollectionDescriptor(field, propsSchema, basePath = "$manifest") {
  const issues = [];
  const add = (path, code, message) => issues.push({ path, code, message });
  const path = basePath + ".collection";
  if (!field || typeof field !== "object" || field.control !== "collection") {
    add(path, "collection_control_required", "A typed collection descriptor is required.");
    return issues;
  }
  const definition = field.collection;
  if (!definition || typeof definition !== "object" || Array.isArray(definition)) {
    add(path, "collection_definition_required", "Collection settings must be an object.");
    return issues;
  }
  const allowed = new Set(["itemLabel", "titleField", "idKey", "minItems", "maxItems", "itemDefaults", "itemFields"]);
  for (const key of Object.keys(definition)) if (!allowed.has(key)) add(path + "." + key, "unknown_collection_property", "Unknown collection setting.");
  const collectionPath = typeof field.path === "string" && field.path.startsWith("props.") ? field.path.slice(6) : "";
  const collectionSchema = schemaAtPath(propsSchema, collectionPath);
  if (!collectionSchema || collectionSchema.type !== "array" || collectionSchema.items?.type !== "object") {
    add(basePath + ".path", "collection_schema_path_invalid", "A collection control must point to an array of object items in the package schema.");
    return issues;
  }
  const itemSchema = collectionSchema.items;
  const idKey = definition.idKey || "id";
  if (typeof idKey !== "string" || !/^[a-z][a-zA-Z0-9_]{0,39}$/.test(idKey) || FORBIDDEN_PATH_PARTS.has(idKey)) {
    add(path + ".idKey", "collection_id_key_invalid", "Collection item ID key must be a safe property name.");
  } else {
    if (!itemSchema.properties?.[idKey]) add(path + ".idKey", "collection_id_key_missing", "The stable item ID must exist in the collection item schema.");
    if (!Array.isArray(itemSchema.required) || !itemSchema.required.includes(idKey)) add(path + ".idKey", "collection_id_key_required", "The stable item ID must be required by the collection item schema.");
  }
  const minItems = definition.minItems ?? collectionSchema.minItems ?? 0;
  const maxItems = definition.maxItems ?? collectionSchema.maxItems ?? 20;
  if (!Number.isInteger(minItems) || minItems < 0 || !Number.isInteger(maxItems) || maxItems < 1 || minItems > maxItems) {
    add(path, "collection_limits_invalid", "Collection item limits must be valid non-negative integers.");
  }
  if (collectionSchema.minItems !== undefined && minItems < collectionSchema.minItems) add(path + ".minItems", "collection_min_below_schema", "The editor cannot allow fewer items than the package schema.");
  if (collectionSchema.maxItems !== undefined && maxItems > collectionSchema.maxItems) add(path + ".maxItems", "collection_max_above_schema", "The editor cannot allow more items than the package schema.");
  if (definition.itemDefaults !== undefined && (!definition.itemDefaults || typeof definition.itemDefaults !== "object" || Array.isArray(definition.itemDefaults))) {
    add(path + ".itemDefaults", "collection_defaults_object_required", "Collection item defaults must be an object.");
  }
  if (!Array.isArray(definition.itemFields) || definition.itemFields.length === 0) {
    add(path + ".itemFields", "collection_item_fields_required", "A collection must declare at least one editable item field.");
    return issues;
  }
  const ids = new Set();
  for (const [index, itemField] of definition.itemFields.entries()) {
    const itemPath = path + ".itemFields[" + index + "]";
    if (!itemField || typeof itemField !== "object" || Array.isArray(itemField)) {
      add(itemPath, "collection_item_field_object_required", "Collection item field must be an object.");
      continue;
    }
    if (typeof itemField.id !== "string" || !/^[a-z][a-z0-9_-]{0,39}$/.test(itemField.id)) add(itemPath + ".id", "collection_item_field_id_invalid", "Collection item field ID is invalid.");
    if (ids.has(itemField.id)) add(itemPath + ".id", "collection_item_field_id_duplicate", "Collection item field IDs must be unique.");
    ids.add(itemField.id);
    const control = itemField.control || "text";
    if (!ITEM_CONTROLS.has(control)) add(itemPath + ".control", "collection_item_control_unsupported", "Collection item control is not supported.");
    const itemFieldSchemaPath = itemField.path || itemField.id;
    const parts = String(itemFieldSchemaPath).split(".");
    if (!parts.length || parts.some((part) => !part || FORBIDDEN_PATH_PARTS.has(part)) || parts[0] === idKey) {
      add(itemPath + ".path", "collection_item_path_unsafe", "Collection fields cannot edit the stable ID or use unsafe paths.");
    } else {
      const target = schemaAtPath(itemSchema, itemFieldSchemaPath);
      if (!target) add(itemPath + ".path", "collection_item_path_not_in_schema", "Collection item field path must exist in the item schema.");
      else if (control === "toggle" && target.type !== "boolean") add(itemPath + ".control", "collection_toggle_type_mismatch", "Toggle controls must map to boolean fields.");
      else if (control === "number" && target.type !== "number" && target.type !== "integer") add(itemPath + ".control", "collection_number_type_mismatch", "Number controls must map to numeric fields.");
      else if (["text", "textarea", "select", "image-asset"].includes(control) && target.type !== "string") add(itemPath + ".control", "collection_text_type_mismatch", "Text and select controls must map to string fields.");
    }
    if (control === "select" && !Array.isArray(itemField.options || itemField.enum)) add(itemPath + ".options", "collection_select_options_required", "Select controls need declared choices.");
    if (itemField.label !== undefined && (typeof itemField.label !== "string" || !itemField.label.trim() || itemField.label.length > 80)) add(itemPath + ".label", "collection_item_label_invalid", "Collection field labels must be non-empty text up to 80 characters.");
  }
  if (definition.titleField !== undefined && !ids.has(definition.titleField)) add(path + ".titleField", "collection_title_field_unknown", "Collection title field must reference a declared item field ID.");
  return issues;
}


export function validateSimpleEditingManifest(manifest) {
  const issues = [];
  const base = "$manifest.simpleEditing";
  const add = (path, code, message) => issues.push({ path, code, message });
  const capability = manifest?.simpleEditing;
  if (capability === undefined) return issues;
  if (!capability || typeof capability !== "object" || Array.isArray(capability)) {
    add(base, "simple_editing_contract_object_required", "Simple Editing capability must be an object.");
    return issues;
  }
  const allowed = new Set(["contractVersion", "sections", "rendererBindings", "extensions", "capabilities"]);
  for (const key of Object.keys(capability)) if (!allowed.has(key)) add(base + "." + key, "unknown_simple_editing_contract_field", "Unknown Simple Editing contract field.");
  if (capability.contractVersion !== 1) add(base + ".contractVersion", "unsupported_simple_editing_contract_version", "Simple Editing contract version must be 1.");
  if (capability.capabilities !== undefined) {
    if (!capability.capabilities || typeof capability.capabilities !== "object" || Array.isArray(capability.capabilities)) {
      add(base + ".capabilities", "simple_editing_capabilities_object_required", "Simple Editing capabilities must be an object.");
    } else {
      for (const key of Object.keys(capability.capabilities)) if (key !== "sectionOrdering") add(base + ".capabilities." + key, "unknown_simple_editing_capability", "Unknown Simple Editing capability.");
      if (capability.capabilities.sectionOrdering !== undefined && typeof capability.capabilities.sectionOrdering !== "boolean") {
        add(base + ".capabilities.sectionOrdering", "simple_editing_section_ordering_invalid", "Section ordering capability must be boolean.");
      }
    }
  }
  if (!Array.isArray(capability.sections) || capability.sections.length !== manifest.sections.length) {
    add(base + ".sections", "simple_editing_sections_incomplete", "Simple Editing must declare every registered package section exactly once.");
  }
  const sectionTypes = new Set();
  for (const [index, entry] of (Array.isArray(capability.sections) ? capability.sections : []).entries()) {
    const path = base + ".sections[" + index + "]";
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) { add(path, "simple_editing_section_object_required", "Simple Editing section metadata must be an object."); continue; }
    for (const key of Object.keys(entry)) if (!["sectionType", "label", "description"].includes(key)) add(path + "." + key, "unknown_simple_editing_section_field", "Unknown Simple Editing section metadata.");
    const section = manifest.sections.find((item) => item?.type === entry.sectionType);
    if (!section) add(path + ".sectionType", "simple_editing_section_unregistered", "Simple Editing section must reference a registered package section.");
    if (sectionTypes.has(entry.sectionType)) add(path + ".sectionType", "simple_editing_section_duplicate", "Simple Editing section metadata must be unique.");
    sectionTypes.add(entry.sectionType);
    if (typeof entry.label !== "string" || !entry.label.trim() || entry.label.length > 40) add(path + ".label", "simple_editing_section_label_invalid", "Section labels must be non-empty text up to 40 characters.");
    if (entry.description !== undefined && (typeof entry.description !== "string" || entry.description.length > 160)) add(path + ".description", "simple_editing_section_description_invalid", "Section descriptions must be text up to 160 characters.");
  }
  if (Array.isArray(manifest.sections) && sectionTypes.size !== manifest.sections.length) {
    add(base + ".sections", "simple_editing_section_coverage_mismatch", "Simple Editing section metadata must cover all registered sections.");
  }
  if (!Array.isArray(capability.rendererBindings)) add(base + ".rendererBindings", "simple_editing_renderer_bindings_required", "Renderer bindings must be an array.");
  const bindingKeys = new Set();
  for (const [index, binding] of (Array.isArray(capability.rendererBindings) ? capability.rendererBindings : []).entries()) {
    const path = base + ".rendererBindings[" + index + "]";
    if (!binding || typeof binding !== "object" || Array.isArray(binding)) { add(path, "simple_editing_renderer_binding_object_required", "Renderer binding must be an object."); continue; }
    for (const key of Object.keys(binding)) if (!["sectionType", "fieldId", "path"].includes(key)) add(path + "." + key, "unknown_simple_editing_renderer_binding_field", "Unknown renderer binding property.");
    const section = manifest.sections.find((item) => item?.type === binding.sectionType);
    const field = section?.editor?.find((item) => item?.id === binding.fieldId);
    if (!section) add(path + ".sectionType", "simple_editing_renderer_section_unknown", "Renderer binding must reference a registered section.");
    if (!field) add(path + ".fieldId", "simple_editing_renderer_field_unknown", "Renderer binding must reference an editor field in that section.");
    if (typeof binding.path !== "string" || !binding.path.startsWith("props.") || binding.path.split(".").some((part) => !part || FORBIDDEN_PATH_PARTS.has(part))) {
      add(path + ".path", "simple_editing_renderer_path_invalid", "Renderer paths must be safe props paths.");
    } else if (field) {
      const matches = field.control === "collection"
        ? binding.path.startsWith(field.path + ".@{itemId}.")
        : binding.path === field.path;
      if (!matches) add(path + ".path", "simple_editing_renderer_path_mismatch", "Renderer path must map to the declared field or one of its collection item fields.");
    }
    const key = binding.sectionType + ":" + binding.path;
    if (bindingKeys.has(key)) add(path, "simple_editing_renderer_binding_duplicate", "Renderer paths must be unique within a section.");
    bindingKeys.add(key);
  }
  if (capability.extensions !== undefined && (!Array.isArray(capability.extensions) || capability.extensions.some((value) => typeof value !== "string" || !/^[a-z][a-z0-9_-]{0,39}$/.test(value)))) {
    add(base + ".extensions", "simple_editing_extensions_invalid", "Extension identifiers must be an array of safe lowercase IDs.");
  }
  return issues;
}
