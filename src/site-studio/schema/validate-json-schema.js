const ALLOWED_TYPES = new Set(["object", "string", "number", "integer", "boolean", "array"]);
const ALLOWED_KEYS = {
  object: new Set(["type", "properties", "required", "additionalProperties"]),
  string: new Set(["type", "minLength", "maxLength", "enum", "pattern"]),
  number: new Set(["type", "minimum", "maximum"]),
  integer: new Set(["type", "minimum", "maximum"]),
  boolean: new Set(["type"]),
  array: new Set(["type", "items", "minItems", "maxItems"])
};

function issue(path, code, message) {
  return { path, code, message };
}

export function validateSchemaDefinition(schema, path = "$schema") {
  const issues = [];
  if (!schema || typeof schema !== "object" || Array.isArray(schema)) {
    return [issue(path, "schema_object_required", "Schema must be an object.")];
  }
  if (!ALLOWED_TYPES.has(schema.type)) {
    return [issue(path + ".type", "unsupported_schema_type", "Schema type is not supported.")];
  }
  for (const key of Object.keys(schema)) {
    if (!ALLOWED_KEYS[schema.type].has(key)) {
      issues.push(issue(path + "." + key, "unsupported_schema_keyword", "Schema keyword is not supported."));
    }
  }
  if (schema.type === "object") {
    if (!schema.properties || typeof schema.properties !== "object" || Array.isArray(schema.properties)) {
      issues.push(issue(path + ".properties", "object_properties_required", "Object schemas require properties."));
    }
    if (schema.additionalProperties !== false) {
      issues.push(issue(path + ".additionalProperties", "additional_properties_must_be_false", "Object schemas must reject unknown properties."));
    }
    if (schema.required !== undefined && (!Array.isArray(schema.required) || schema.required.some((item) => typeof item !== "string"))) {
      issues.push(issue(path + ".required", "invalid_required_list", "Required must be an array of property names."));
    }
    for (const [key, child] of Object.entries(schema.properties || {})) {
      issues.push(...validateSchemaDefinition(child, path + ".properties." + key));
    }
    for (const key of schema.required || []) {
      if (!Object.prototype.hasOwnProperty.call(schema.properties || {}, key)) {
        issues.push(issue(path + ".required", "required_property_missing", "Required property must be declared."));
      }
    }
  }
  if (schema.type === "array") {
    if (!schema.items) issues.push(issue(path + ".items", "array_items_required", "Array schemas require an item schema."));
    else issues.push(...validateSchemaDefinition(schema.items, path + ".items"));
    if (schema.minItems !== undefined && (!Number.isInteger(schema.minItems) || schema.minItems < 0)) issues.push(issue(path + ".minItems", "invalid_min_items", "minItems must be a non-negative integer."));
    if (schema.maxItems !== undefined && (!Number.isInteger(schema.maxItems) || schema.maxItems < 0)) issues.push(issue(path + ".maxItems", "invalid_max_items", "maxItems must be a non-negative integer."));
    if (schema.minItems !== undefined && schema.maxItems !== undefined && schema.minItems > schema.maxItems) issues.push(issue(path, "invalid_array_bounds", "minItems cannot exceed maxItems."));
  }
  if (schema.type === "string") {
    if (schema.minLength !== undefined && (!Number.isInteger(schema.minLength) || schema.minLength < 0)) issues.push(issue(path + ".minLength", "invalid_min_length", "minLength must be a non-negative integer."));
    if (schema.maxLength !== undefined && (!Number.isInteger(schema.maxLength) || schema.maxLength < 0)) issues.push(issue(path + ".maxLength", "invalid_max_length", "maxLength must be a non-negative integer."));
    if (schema.enum !== undefined && (!Array.isArray(schema.enum) || schema.enum.some((item) => typeof item !== "string"))) issues.push(issue(path + ".enum", "invalid_enum", "String enum must contain strings only."));
    if (schema.pattern !== undefined && typeof schema.pattern !== "string") issues.push(issue(path + ".pattern", "invalid_pattern", "Pattern must be a string."));
    if (schema.pattern !== undefined && schema.pattern.length > 160) issues.push(issue(path + ".pattern", "pattern_too_long", "Pattern exceeds the bounded pattern limit."));
    if (schema.pattern !== undefined) {
      try { new RegExp(schema.pattern); } catch { issues.push(issue(path + ".pattern", "invalid_pattern", "Pattern is not a valid regular expression.")); }
    }
  }
  if (schema.type === "number" || schema.type === "integer") {
    for (const key of ["minimum", "maximum"]) {
      if (schema[key] !== undefined && (typeof schema[key] !== "number" || !Number.isFinite(schema[key]))) issues.push(issue(path + "." + key, "invalid_numeric_bound", "Numeric bounds must be finite numbers."));
    }
    if (schema.minimum !== undefined && schema.maximum !== undefined && schema.minimum > schema.maximum) issues.push(issue(path, "invalid_numeric_bounds", "Minimum cannot exceed maximum."));
  }
  return issues;
}

export function validateAgainstSchema(value, schema, path = "$") {
  const issues = [];
  const fail = (code, message) => issues.push(issue(path, code, message));
  if (!schema || typeof schema !== "object") return [issue(path, "schema_missing", "A trusted schema is required.")];
  if (schema.type === "object") {
    if (!value || typeof value !== "object" || Array.isArray(value)) return [issue(path, "type_mismatch", "Expected an object.")];
    for (const key of schema.required || []) {
      if (!Object.prototype.hasOwnProperty.call(value, key)) issues.push(issue(path + "." + key, "required", "This field is required."));
    }
    for (const key of Object.keys(value)) {
      if (!Object.prototype.hasOwnProperty.call(schema.properties || {}, key)) issues.push(issue(path + "." + key, "unknown_property", "Unknown property is not allowed."));
    }
    for (const [key, child] of Object.entries(schema.properties || {})) {
      if (Object.prototype.hasOwnProperty.call(value, key)) issues.push(...validateAgainstSchema(value[key], child, path + "." + key));
    }
    return issues;
  }
  if (schema.type === "array") {
    if (!Array.isArray(value)) return [issue(path, "type_mismatch", "Expected an array.")];
    if (schema.minItems !== undefined && value.length < schema.minItems) fail("too_few_items", "The array contains too few items.");
    if (schema.maxItems !== undefined && value.length > schema.maxItems) fail("too_many_items", "The array contains too many items.");
    value.forEach((item, index) => issues.push(...validateAgainstSchema(item, schema.items, path + "[" + index + "]")));
    return issues;
  }
  if (schema.type === "string") {
    if (typeof value !== "string") return [issue(path, "type_mismatch", "Expected text.")];
    if (schema.minLength !== undefined && value.length < schema.minLength) fail("too_short", "Text is shorter than the allowed minimum.");
    if (schema.maxLength !== undefined && value.length > schema.maxLength) fail("too_long", "Text exceeds the allowed maximum.");
    if (schema.enum && !schema.enum.includes(value)) fail("not_in_enum", "Value is not an allowed option.");
    if (schema.pattern && !(new RegExp(schema.pattern)).test(value)) fail("pattern_mismatch", "Value has an invalid format.");
    return issues;
  }
  if (schema.type === "number" || schema.type === "integer") {
    if (typeof value !== "number" || !Number.isFinite(value) || (schema.type === "integer" && !Number.isInteger(value))) return [issue(path, "type_mismatch", "Expected a valid " + schema.type + ".")];
    if (schema.minimum !== undefined && value < schema.minimum) fail("below_minimum", "Value is below the allowed minimum.");
    if (schema.maximum !== undefined && value > schema.maximum) fail("above_maximum", "Value exceeds the allowed maximum.");
    return issues;
  }
  if (schema.type === "boolean") {
    if (typeof value !== "boolean") fail("type_mismatch", "Expected a boolean.");
    return issues;
  }
  return [issue(path, "unsupported_schema_type", "Schema type is not supported.")];
}
