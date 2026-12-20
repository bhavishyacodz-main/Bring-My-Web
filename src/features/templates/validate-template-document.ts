import type { JsonSchema, JsonValue, SiteDocument, TemplatePackage } from "./template-types";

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

function validateValue(value: unknown, schema: JsonSchema, path: string, issues: ValidationIssue[]): void {
  if (schema.type && !matchesType(value, schema.type)) {
    issues.push({ path, message: `Expected ${schema.type}` });
    return;
  }
  if (schema.enum && !schema.enum.some((candidate) => Object.is(candidate, value))) {
    issues.push({ path, message: "Value is not an allowed option" });
  }
  if (typeof value === "string") {
    if (schema.minLength !== undefined && value.length < schema.minLength) issues.push({ path, message: "Text is too short" });
    if (schema.maxLength !== undefined && value.length > schema.maxLength) issues.push({ path, message: "Text is too long" });
  }
  if (typeof value === "number") {
    if (schema.minimum !== undefined && value < schema.minimum) issues.push({ path, message: "Number is below the minimum" });
    if (schema.maximum !== undefined && value > schema.maximum) issues.push({ path, message: "Number exceeds the maximum" });
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) issues.push({ path, message: "Too few items" });
    if (schema.maxItems !== undefined && value.length > schema.maxItems) issues.push({ path, message: "Too many items" });
    if (schema.items) value.forEach((item, index) => validateValue(item, schema.items!, `${path}[${index}]`, issues));
  }
  if (isRecord(value)) {
    for (const required of schema.required ?? []) {
      if (!(required in value)) issues.push({ path: `${path}.${required}`, message: "Required field is missing" });
    }
    for (const [key, child] of Object.entries(value)) {
      const childSchema = schema.properties?.[key];
      if (childSchema) validateValue(child, childSchema, `${path}.${key}`, issues);
      else if (schema.additionalProperties === false) issues.push({ path: `${path}.${key}`, message: "Unknown field" });
    }
  }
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
    if (Array.isArray(current.value)) {
      current.value.forEach((child) => pending.push({ value: child, depth: current.depth + 1 }));
      continue;
    }
    if (!isRecord(current.value)) return false;
    Object.values(current.value).forEach((child) => pending.push({ value: child, depth: current.depth + 1 }));
  }
  return true;
}

function isSafeUrl(value: string): boolean {
  if (value === "") return true;
  if (value.trim() !== value || /[\u0000-\u001f\u007f\\]/.test(value)) return false;
  if (value.startsWith("#") || (value.startsWith("/") && !value.startsWith("//")) ||
      value.startsWith("./") || value.startsWith("../")) return true;
  if (value.startsWith("//")) return false;

  const scheme = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(value)?.[1]?.toLowerCase();
  if (scheme && !["http", "https", "mailto", "tel"].includes(scheme)) return false;
  if (scheme === "http" || scheme === "https") {
    try {
      const parsed = new URL(value);
      return (parsed.protocol === "http:" || parsed.protocol === "https:") &&
        parsed.hostname.length > 0 && !parsed.username && !parsed.password;
    } catch {
      return false;
    }
  }
  if (scheme === "mailto" || scheme === "tel") {
    try {
      const parsed = new URL(value);
      if (parsed.protocol !== scheme + ":" || parsed.username || parsed.password) return false;
      if (scheme === "mailto") return /^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$/.test(parsed.pathname);
      return /^\\+?[0-9().\\-\\s]{5,24}$/.test(parsed.pathname);
    } catch {
      return false;
    }
  }
  return !scheme;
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
      if (typeof child === "string" && /(?:url|href|website)$/i.test(key) && !isSafeUrl(child)) {
        issues.push({ path: childPath, message: "URL must use a safe web, mail, telephone or local-link destination" });
      }
      pending.push({ value: child, path: childPath, depth: current.depth + 1 });
    }
  }
}

export function validateTemplateDocument(document: unknown, template: TemplatePackage): ValidationResult {
  const issues: ValidationIssue[] = [];
  if (!isRecord(document)) return { valid: false, issues: [{ path: "$", message: "Document must be an object" }] };
  const checkKeys = (value: Record<string, unknown>, allowed: readonly string[], path: string) => {
    for (const key of Object.keys(value)) {
      if (!allowed.includes(key)) issues.push({ path: `${path}.${key}`, message: "Unknown field" });
    }
  };
  checkKeys(document, ["site", "sections", "registration", "metadata"], "$");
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
    const maxFields = (template.schema.registration as { maxFields?: number } | undefined)?.maxFields ?? 8;
    if (document.registration.fields.length > maxFields) {
      issues.push({ path: "$.registration.fields", message: `At most ${maxFields} registration fields are allowed` });
    }
  }
  if (!isRecord(document.metadata) || !isJsonValue(document.metadata)) {
    issues.push({ path: "$.metadata", message: "Metadata must contain JSON data only" });
  }
  if (!Array.isArray(document.sections)) return { valid: false, issues };

  const definitions = new Map(template.schema.sections.map((section) => [section.type, section]));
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

  for (const definition of template.schema.sections) {
    const count = counts.get(definition.type) ?? 0;
    if (definition.required && count === 0) issues.push({ path: "$.sections", message: `Required section "${definition.type}" is missing` });
    if (definition.singleton && count > 1) issues.push({ path: "$.sections", message: `Section "${definition.type}" may appear only once` });
  }

  return issues.length ? { valid: false, issues } : { valid: true, issues: [] };
}

export function cloneTemplateDefaultDocument(template: TemplatePackage): SiteDocument {
  return JSON.parse(JSON.stringify(template.defaultDocument)) as SiteDocument;
}
