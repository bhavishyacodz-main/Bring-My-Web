import { isSafeCustomerUrl } from "./customer-url";
import type { JsonSchema, JsonValue, SiteDocument, TemplatePackage, TemplateSectionSchema } from "./template-types";

type ValidationIssue = { path: string; message: string };
type ValidationResult = { valid: true; issues: [] } | { valid: false; issues: ValidationIssue[] };

const MAX_DOCUMENT_DEPTH = 64;
const MAX_DOCUMENT_NODES = 50_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function matchesType(value: unknown, type: JsonSchema["type"]): boolean {
  switch (type) {
    case "object": return isRecord(value);
    case "array": return Array.isArray(value);
    case "string": return typeof value === "string";
    case "number": return typeof value === "number" && Number.isFinite(value);
    case "integer": return typeof value === "number" && Number.isInteger(value);
    case "boolean": return typeof value === "boolean";
    case "null": return value === null;
    default: return true;
  }
}

const SCHEMA_INTEGER_MAX = 2_147_483_647;
const SCHEMA_TYPES = new Set(["object", "array", "string", "number", "integer", "boolean", "null"]);

function validateSchemaContract(schema: unknown, path: string, issues: ValidationIssue[]): void {
  if (!isRecord(schema)) {
    issues.push({ path, message: "Schema node must be an object" });
    return;
  }
  if (schema.type !== undefined && (typeof schema.type !== "string" || !SCHEMA_TYPES.has(schema.type))) {
    issues.push({ path: path + ".type", message: "Schema type is not supported" });
  }
  for (const key of ["minimum", "maximum"] as const) {
    const bound = schema[key];
    if (bound !== undefined && (typeof bound !== "number" || !Number.isFinite(bound))) {
      issues.push({ path, message: `Schema ${key} must be a finite number` });
    }
  }
  if (schema.multipleOf !== undefined &&
      (typeof schema.multipleOf !== "number" || !Number.isFinite(schema.multipleOf) || schema.multipleOf <= 0)) {
    issues.push({ path, message: "Schema multipleOf must be a positive finite number" });
  }
  for (const key of ["minLength", "maxLength", "minItems", "maxItems"] as const) {
    const limit = schema[key];
    if (limit !== undefined && (typeof limit !== "number" || !Number.isSafeInteger(limit) || limit < 0 || limit > SCHEMA_INTEGER_MAX)) {
      issues.push({ path, message: `Schema ${key} must be a non-negative 32-bit integer` });
    }
  }
  if (schema.properties !== undefined) {
    if (!isRecord(schema.properties)) issues.push({ path: path + ".properties", message: "Schema properties must be an object" });
    else for (const [key, childSchema] of Object.entries(schema.properties)) {
      validateSchemaContract(childSchema, path + ".properties." + key, issues);
    }
  }
  if (schema.items !== undefined) validateSchemaContract(schema.items, path + ".items", issues);
  if (schema.required !== undefined && (!Array.isArray(schema.required) || !schema.required.every((item) => typeof item === "string"))) {
    issues.push({ path: path + ".required", message: "Schema required must be an array of strings" });
  }
  if (schema.enum !== undefined && (!Array.isArray(schema.enum) || !schema.enum.every(isJsonValue))) {
    issues.push({ path: path + ".enum", message: "Schema enum must contain finite JSON values" });
  }
  if (schema.additionalProperties !== undefined && typeof schema.additionalProperties !== "boolean") {
    issues.push({ path: path + ".additionalProperties", message: "Schema additionalProperties must be boolean" });
  }
}

function validateValue(value: unknown, schema: JsonSchema, path: string, issues: ValidationIssue[]): void {
  if (!isRecord(schema)) return;
  if (typeof schema.type === "string" && SCHEMA_TYPES.has(schema.type) &&
      !matchesType(value, schema.type as JsonSchema["type"])) {
    issues.push({ path, message: `Expected ${schema.type}` });
    return;
  }
  if (Array.isArray(schema.enum) && !schema.enum.some((candidate) =>
    (candidate === null || typeof candidate !== "object") && candidate === value)) {
    issues.push({ path, message: "Value is not an allowed option" });
  }
  if (typeof value === "string") {
    if (typeof schema.minLength === "number" && value.length < schema.minLength) issues.push({ path, message: "Text is too short" });
    if (typeof schema.maxLength === "number" && value.length > schema.maxLength) issues.push({ path, message: "Text is too long" });
  }
  if (typeof value === "number") {
    if (typeof schema.minimum === "number" && Number.isFinite(schema.minimum) && value < schema.minimum) {
      issues.push({ path, message: "Number is below the minimum" });
    }
    if (typeof schema.maximum === "number" && Number.isFinite(schema.maximum) && value > schema.maximum) {
      issues.push({ path, message: "Number exceeds the maximum" });
    }
    if (typeof schema.multipleOf === "number" && Number.isFinite(schema.multipleOf) && schema.multipleOf > 0) {
      const quotient = value / schema.multipleOf;
      if (Math.abs(quotient - Math.round(quotient)) > 1e-9) {
        issues.push({ path, message: "Number is not a multiple of " + schema.multipleOf });
      }
    }
  }
  if (Array.isArray(value)) {
    if (typeof schema.minItems === "number" && value.length < schema.minItems) issues.push({ path, message: "Too few items" });
    if (typeof schema.maxItems === "number" && value.length > schema.maxItems) issues.push({ path, message: "Too many items" });
    if (isRecord(schema.items)) {
      const itemProperties = isRecord(schema.items.properties) ? schema.items.properties : {};
      if (Object.hasOwn(itemProperties, "id")) {
        const seenIds = new Set<string>();
        value.forEach((item, index) => {
          if (!isRecord(item) || typeof item.id !== "string") return;
          if (seenIds.has(item.id)) {
            issues.push({ path: path + "[" + index + "].id", message: "Collection item IDs must be unique within their list" });
          } else {
            seenIds.add(item.id);
          }
        });
      }
      value.forEach((item, index) => validateValue(item, schema.items as JsonSchema, path + "[" + index + "]", issues));
    }
  }
  if (isRecord(value)) {
    if (Array.isArray(schema.required)) {
      for (const required of schema.required) {
        if (typeof required === "string" && !Object.hasOwn(value, required)) {
          issues.push({ path: `${path}.${required}`, message: "Required field is missing" });
        }
      }
    }
    const properties = isRecord(schema.properties) ? schema.properties : {};
    for (const [key, child] of Object.entries(value)) {
      if (Object.hasOwn(properties, key)) {
        const childSchema = properties[key];
        if (isRecord(childSchema)) validateValue(child, childSchema as JsonSchema, `${path}.${key}`, issues);
      } else if (schema.additionalProperties === false) {
        issues.push({ path: `${path}.${key}`, message: "Unknown field" });
      }
    }
  }
}

function appendBoundedChildren(
  pending: Array<{ value: unknown; depth: number }>,
  value: unknown,
  depth: number,
  visited: number,
): boolean {
  if (Array.isArray(value)) {
    if (value.length === 0) return true;
    if (depth >= MAX_DOCUMENT_DEPTH ||
        visited + pending.length + value.length > MAX_DOCUMENT_NODES) return false;
    for (const child of value) pending.push({ value: child, depth: depth + 1 });
    return true;
  }
  if (isRecord(value)) {
    const keys = Object.keys(value);
    if (keys.length === 0) return true;
    if (depth >= MAX_DOCUMENT_DEPTH ||
        visited + pending.length + keys.length > MAX_DOCUMENT_NODES) return false;
    for (const key of keys) pending.push({ value: value[key], depth: depth + 1 });
  }
  return true;
}

function isWithinJsonLimits(value: unknown): boolean {
  const pending: Array<{ value: unknown; depth: number }> = [{ value, depth: 0 }];
  let visited = 0;
  while (pending.length) {
    const current = pending.pop()!;
    visited += 1;
    if (visited > MAX_DOCUMENT_NODES || current.depth > MAX_DOCUMENT_DEPTH ||
        !appendBoundedChildren(pending, current.value, current.depth, visited)) return false;
  }
  return true;
}

function isJsonValue(value: unknown): value is JsonValue {
  const pending: Array<{ value: unknown; depth: number }> = [{ value, depth: 0 }];
  let visited = 0;
  while (pending.length) {
    const current = pending.pop()!;
    visited += 1;
    if (visited > MAX_DOCUMENT_NODES || current.depth > MAX_DOCUMENT_DEPTH) return false;
    if (current.value === null || typeof current.value === "string" || typeof current.value === "boolean") continue;
    if (typeof current.value === "number") {
      if (!Number.isFinite(current.value)) return false;
      continue;
    }
    if (!Array.isArray(current.value) && !isRecord(current.value)) return false;
    if (!appendBoundedChildren(pending, current.value, current.depth, visited)) return false;
  }
  return true;
}


function validateSafeUrlFields(value: unknown, path: string, issues: ValidationIssue[]): void {
  const pending: Array<{ value: unknown; path: string; depth: number }> = [{ value, path, depth: 0 }];
  let visited = 0;
  while (pending.length) {
    const current = pending.pop()!;
    visited += 1;
    if (visited > MAX_DOCUMENT_NODES) {
      issues.push({ path, message: "Document contains too many nested values" });
      return;
    }
    if (current.depth > MAX_DOCUMENT_DEPTH) {
      issues.push({ path: current.path, message: "Document nesting exceeds the supported depth" });
      continue;
    }
    if (Array.isArray(current.value)) {
      current.value.forEach((child, index) => pending.push({
        value: child, path: current.path + "[" + index + "]", depth: current.depth + 1,
      }));
      continue;
    }
    if (!isRecord(current.value)) continue;
    for (const [key, child] of Object.entries(current.value)) {
      const childPath = current.path + "." + key;
      if (typeof child === "string" && /(?:url|href|website)$/i.test(key) && !isSafeCustomerUrl(child)) {
        issues.push({ path: childPath, message: "URL must use a safe web, mail, telephone or local-link destination" });
      }
      pending.push({ value: child, path: childPath, depth: current.depth + 1 });
    }
  }
}

export function validateTemplateDocument(document: unknown, template: TemplatePackage): ValidationResult {
  const issues: ValidationIssue[] = [];
  // Bound schema recursion before validateSchemaContract walks properties/items.
  // Keep JSON-value validation separate so malformed numeric keywords retain
  // their specific diagnostics below instead of being masked by a generic error.
  if (!isWithinJsonLimits(template.schema)) {
    return { valid: false, issues: [{
      path: "$.schema",
      message: "Template schema exceeds supported depth or node limits",
    }] };
  }
  if (!isRecord(document)) return { valid: false, issues: [{ path: "$", message: "Document must be an object" }] };

  // Validate registration policy independently of customer document shape so
  // malformed package contracts cannot hide behind a malformed document.
  const registrationSchema = template.schema.registration;
  if (!isRecord(registrationSchema)) {
    issues.push({ path: "$.schema.registration", message: "Registration schema must be an object" });
  }
  const configuredMaxFields = isRecord(registrationSchema) ? registrationSchema.maxFields : undefined;
  const maxFields = configuredMaxFields === undefined ? 8 : configuredMaxFields;
  const maxFieldsValid = typeof maxFields === "number" &&
    Number.isSafeInteger(maxFields) && maxFields >= 0 && maxFields <= SCHEMA_INTEGER_MAX;
  if (!maxFieldsValid) {
    issues.push({ path: "$.schema.registration.maxFields", message: "Registration maxFields must be a non-negative 32-bit integer" });
  }
  if (!isWithinJsonLimits(document)) {
    issues.push({
      path: "$",
      message: "Document nesting depth or node count exceeds supported limits",
    });
    return { valid: false, issues };
  }

  const checkKeys = (value: Record<string, unknown>, allowed: readonly string[], path: string) => {
    for (const key of Object.keys(value)) {
      if (!allowed.includes(key)) issues.push({ path: `${path}.${key}`, message: "Unknown field" });
    }
  };
  checkKeys(document, ["site", "sections", "registration", "metadata"], "$");
  if (!isJsonValue(document)) {
    issues.push({ path: "$", message: "Document must contain finite JSON data within supported limits" });
  }
  validateSafeUrlFields(document, "$", issues);
  if (!isRecord(document.site) || typeof document.site.title !== "string" || typeof document.site.description !== "string") {
    issues.push({ path: "$.site", message: "Site title and description are required" });
  } else {
    checkKeys(document.site, ["title", "description"], "$.site");
    if (document.site.title.length > 120) issues.push({ path: "$.site.title", message: "Site title is too long" });
    if (document.site.description.length > 320) issues.push({ path: "$.site.description", message: "Site description is too long" });
  }
  if (!Array.isArray(document.sections)) {
    issues.push({ path: "$.sections", message: "Sections must be an array" });
  }
  if (!isRecord(document.registration) || !Array.isArray(document.registration.fields)) {
    issues.push({ path: "$.registration.fields", message: "Registration fields must be an array" });
  } else {
    checkKeys(document.registration, ["fields"], "$.registration");
    if (maxFieldsValid && typeof maxFields === "number" && document.registration.fields.length > maxFields) {
      issues.push({ path: "$.registration.fields", message: `At most ${maxFields} registration fields are allowed` });
    }
  }
  if (!isRecord(document.metadata) || !isJsonValue(document.metadata)) {
    issues.push({ path: "$.metadata", message: "Metadata must contain JSON data only" });
  }
  if (!Array.isArray(document.sections)) return { valid: false, issues };

  const rawSchemaSections: unknown = template.schema.sections;
  if (!Array.isArray(rawSchemaSections)) {
    issues.push({ path: "$.schema.sections", message: "Template schema sections must be an array" });
    return { valid: false, issues };
  }
  const schemaSections: TemplateSectionSchema[] = [];
  const schemaSectionTypes = new Set<string>();
  rawSchemaSections.forEach((rawDefinition, index) => {
    const path = "$.schema.sections[" + index + "]";
    if (!isRecord(rawDefinition)) {
      issues.push({ path, message: "Template section definition must be an object" });
      return;
    }
    if (typeof rawDefinition.type !== "string" || rawDefinition.type.length === 0) {
      issues.push({ path: path + ".type", message: "Template section type must be a non-empty string" });
    }
    if (rawDefinition.required !== undefined && typeof rawDefinition.required !== "boolean") {
      issues.push({ path: path + ".required", message: "Template section required flag must be boolean" });
    }
    if (rawDefinition.singleton !== undefined && typeof rawDefinition.singleton !== "boolean") {
      issues.push({ path: path + ".singleton", message: "Template section singleton flag must be boolean" });
    }
    validateSchemaContract(rawDefinition.propsSchema, path + ".propsSchema", issues);
    if (typeof rawDefinition.type === "string" && rawDefinition.type.length > 0) {
      if (schemaSectionTypes.has(rawDefinition.type)) {
        issues.push({ path: path + ".type", message: "Template section schema types must be unique" });
      }
      schemaSectionTypes.add(rawDefinition.type);
      schemaSections.push(rawDefinition as unknown as TemplateSectionSchema);
    }
  });

  if (!isJsonValue(template.schema)) {
    // Always fail closed on non-JSON schema data, even when another schema
    // contract issue was already reported. Specific diagnostics above remain
    // available; this generic issue closes gaps in ignored/extension fields.
    issues.push({ path: "$.schema", message: "Template schema must contain finite JSON data" });
  }

  const definitions = new Map(schemaSections.map((section) => [section.type, section]));
  const counts = new Map<string, number>();
  const ids = new Set<string>();

  document.sections.forEach((rawSection, index) => {
    const path = `$.sections[${index}]`;
    if (!isRecord(rawSection)) {
      issues.push({ path, message: "Section must be an object" });
      return;
    }
    checkKeys(rawSection, ["id", "type", "enabled", "props"], path);
    const { id, type, enabled, props } = rawSection;
    if (!Object.hasOwn(rawSection, "props")) {
      issues.push({ path: `${path}.props`, message: "Section props are required" });
      return;
    }
    if (typeof id !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(id)) issues.push({ path: `${path}.id`, message: "Section ID must use 1–80 letters, numbers, underscores or hyphens" });
    else if (ids.has(id)) issues.push({ path: `${path}.id`, message: "Section IDs must be unique" });
    else ids.add(id);
    if (typeof type !== "string") {
      issues.push({ path: `${path}.type`, message: "Section type is required" });
      return;
    }
    if (typeof enabled !== "boolean") issues.push({ path: `${path}.enabled`, message: "Section enabled flag must be boolean" });
    const definition = definitions.get(type);
    if (!definition) {
      issues.push({ path: `${path}.type`, message: "Section type is not registered for this template" });
      return;
    }
    counts.set(type, (counts.get(type) ?? 0) + 1);
    validateValue(props, definition.propsSchema, `${path}.props`, issues);
  });

  for (const definition of schemaSections) {
    const count = counts.get(definition.type) ?? 0;
    if (definition.required && count === 0) issues.push({ path: "$.sections", message: `Required section "${definition.type}" is missing` });
    if (definition.singleton && count > 1) issues.push({ path: "$.sections", message: `Section "${definition.type}" may appear only once` });
  }

  return issues.length ? { valid: false, issues } : { valid: true, issues: [] };
}

export function cloneTemplateDefaultDocument(template: TemplatePackage): SiteDocument {
  return JSON.parse(JSON.stringify(template.defaultDocument)) as SiteDocument;
}
