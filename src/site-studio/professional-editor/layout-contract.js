const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value) &&
  (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
const hasOnlyStringKeys = (value) => Reflect.ownKeys(value).every((key) => {
  if (typeof key !== "string") return false;
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  return Boolean(descriptor && descriptor.enumerable && Object.prototype.hasOwnProperty.call(descriptor, "value"));
});
const own = (value, key) => Object.prototype.hasOwnProperty.call(value, key);
const FLOW_KEYS = new Set(["type", "width", "alignment", "gap", "columns"]);
const ELEMENT_KEYS = new Set(["width", "alignment"]);
const ROOT_KEYS = new Set(["contractVersion", "flow", "elements", "responsive"]);
const CAPABILITY_KEYS = new Set(["contractVersion", "flowTypes", "widths", "alignments", "gaps", "columns", "elementTargets", "breakpoints", "responsiveFields"]);
const BREAKPOINTS = ["tablet", "mobile"];
const FLOW_TYPES = ["stack", "row", "grid"];
const WIDTHS = ["content", "wide", "full"];
const ALIGNMENTS = ["start", "center", "end", "stretch"];
const GAPS = ["compact", "comfortable", "spacious"];
const RESPONSIVE_FIELDS = ["flow", "elements"];
const RESERVED_PATH_SEGMENTS = new Set(["__proto__", "prototype", "constructor"]);

function issue(path, code, message) {
  return { path, code, message };
}

function allowed(value, values) {
  return Array.isArray(values) && values.includes(value);
}

function validateStringList(value, allowedValues, path, issues) {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) {
    issues.push(issue(path, "capability_list_required", "This capability must be a plain array of approved values."));
    return [];
  }
  const normalized = [];
  const seen = new Set();
  const expectedKeys = new Set(["length"]);
  for (let index = 0; index < value.length; index += 1) expectedKeys.add(String(index));
  const ownKeys = Reflect.ownKeys(value);
  if (ownKeys.length !== expectedKeys.size || ownKeys.some((key) => typeof key !== "string" || !expectedKeys.has(key))) {
    issues.push(issue(path, "capability_list_malformed", "Capability arrays must be dense and contain no extra properties."));
  }
  for (let index = 0; index < value.length; index += 1) {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
    const item = descriptor && Object.prototype.hasOwnProperty.call(descriptor, "value") ? descriptor.value : undefined;
    if (!descriptor || !descriptor.enumerable || typeof item !== "string" || (allowedValues && !allowedValues.includes(item))) {
      issues.push(issue(path + "[" + index + "]", "capability_value_not_allowed", "This capability value is not in the version 1 vocabulary."));
      continue;
    }
    if (seen.has(item)) {
      issues.push(issue(path + "[" + index + "]", "duplicate_capability_value", "Capability values must be unique."));
      continue;
    }
    seen.add(item);
    normalized.push(item);
  }
  return normalized;
}

/** Validate and detach the package-owned version 1 layout capability. */
export function validateProfessionalLayoutCapability(capability) {
  const issues = [];
  if (!isRecord(capability) || !hasOnlyStringKeys(capability)) {
    return { ok: false, capability: null, issues: [issue("$capability", "layout_capability_required", "A plain version 1 package layout capability is required.")] };
  }
  for (const key of Object.keys(capability)) {
    if (!CAPABILITY_KEYS.has(key)) issues.push(issue("$capability." + key, "unknown_layout_capability_key", "This layout capability field is not supported."));
  }
  if (capability.contractVersion !== 1) {
    issues.push(issue("$capability.contractVersion", "unsupported_layout_capability_version", "Only layout capability version 1 is supported."));
  }

  const normalized = {
    contractVersion: 1,
    flowTypes: validateStringList(capability.flowTypes, FLOW_TYPES, "$capability.flowTypes", issues),
    widths: validateStringList(capability.widths, WIDTHS, "$capability.widths", issues),
    alignments: validateStringList(capability.alignments, ALIGNMENTS, "$capability.alignments", issues),
    gaps: validateStringList(capability.gaps, GAPS, "$capability.gaps", issues),
    elementTargets: [],
    breakpoints: validateStringList(capability.breakpoints, BREAKPOINTS, "$capability.breakpoints", issues),
    responsiveFields: validateStringList(capability.responsiveFields, RESPONSIVE_FIELDS, "$capability.responsiveFields", issues)
  };

  const columns = capability.columns;
  if (!isRecord(columns) || !hasOnlyStringKeys(columns) ||
      Object.keys(columns).some((key) => !["min", "max"].includes(key)) ||
      !Number.isInteger(columns.min) || !Number.isInteger(columns.max) ||
      columns.min < 1 || columns.max > 4 || columns.min > columns.max) {
    issues.push(issue("$capability.columns", "invalid_layout_column_limits", "Column limits must be plain { min, max } integers within 1–4."));
  } else {
    normalized.columns = { min: columns.min, max: columns.max };
  }

  const targets = validateStringList(capability.elementTargets, null, "$capability.elementTargets", issues);
  const seenTargets = new Set();
  for (const [index, target] of targets.entries()) {
    const segments = target.split(".");
    if (!/^props\.[A-Za-z][A-Za-z0-9_.]*$/.test(target) ||
        segments.some((segment) => !segment || RESERVED_PATH_SEGMENTS.has(segment))) {
      issues.push(issue("$capability.elementTargets[" + index + "]", "malformed_layout_target", "Element targets must be safe, registered props paths."));
    } else if (seenTargets.has(target)) {
      issues.push(issue("$capability.elementTargets[" + index + "]", "duplicate_layout_target", "Element targets must be unique."));
    } else {
      seenTargets.add(target);
      normalized.elementTargets.push(target);
    }
  }

  if (normalized.responsiveFields.includes("flow") && normalized.flowTypes.length === 0) {
    issues.push(issue("$capability.responsiveFields", "responsive_flow_capability_missing", "Responsive flow requires at least one approved flow type."));
  }
  if (normalized.responsiveFields.includes("elements") && normalized.elementTargets.length === 0) {
    issues.push(issue("$capability.responsiveFields", "responsive_element_capability_missing", "Responsive element layout requires at least one registered target."));
  }

  return issues.length
    ? { ok: false, capability: null, issues }
    : { ok: true, capability: normalized, issues: [] };
}

function validateFlow(flow, capability, path, issues) {
  if (!isRecord(flow) || !hasOnlyStringKeys(flow)) {
    issues.push(issue(path, "layout_object_required", "Layout flow must be a plain object."));
    return null;
  }
  for (const key of Object.keys(flow)) {
    if (!FLOW_KEYS.has(key)) issues.push(issue(path + "." + key, "unknown_layout_key", "This flow field is not supported."));
  }
  const normalized = {};
  const fields = {
    type: ["flowTypes", "flow_type_not_allowed"],
    width: ["widths", "width_not_allowed"],
    alignment: ["alignments", "alignment_not_allowed"],
    gap: ["gaps", "gap_not_allowed"]
  };
  for (const [field, [capabilityKey, code]] of Object.entries(fields)) {
    if (!own(flow, field)) continue;
    if (!allowed(flow[field], capability[capabilityKey])) {
      issues.push(issue(path + "." + field, code, "The selected value is not enabled by this package."));
    } else normalized[field] = flow[field];
  }
  if (own(flow, "columns")) {
    const limits = capability.columns;
    if (!Number.isInteger(flow.columns) || flow.columns < limits.min || flow.columns > limits.max) {
      issues.push(issue(path + ".columns", "columns_out_of_range", "Columns must be an integer within the package limits."));
    } else normalized.columns = flow.columns;
  }
  return normalized;
}

function validateElements(elements, capability, path, issues) {
  if (!isRecord(elements) || !hasOnlyStringKeys(elements)) {
    issues.push(issue(path, "layout_object_required", "Element layouts must be a plain object."));
    return null;
  }
  const normalized = {};
  for (const [target, value] of Object.entries(elements)) {
    const segments = target.split(".");
    if (!/^props\.[A-Za-z][A-Za-z0-9_.]*$/.test(target) ||
        segments.some((segment) => !segment || RESERVED_PATH_SEGMENTS.has(segment))) {
      issues.push(issue(path + "." + target, "malformed_layout_target", "Element targets must use a safe registered props path."));
      continue;
    }
    if (!capability.elementTargets.includes(target)) {
      issues.push(issue(path + "." + target, "unregistered_layout_target", "This element is not registered for layout editing."));
      continue;
    }
    if (!isRecord(value) || !hasOnlyStringKeys(value)) {
      issues.push(issue(path + "." + target, "layout_object_required", "Element layout must be a plain object."));
      continue;
    }
    const entry = {};
    for (const key of Object.keys(value)) {
      if (!ELEMENT_KEYS.has(key)) {
        issues.push(issue(path + "." + target + "." + key, "unknown_element_layout_key", "This element layout field is not supported."));
      } else {
        const values = key === "width" ? capability.widths : capability.alignments;
        if (!allowed(value[key], values)) {
          issues.push(issue(path + "." + target + "." + key, "element_layout_value_not_allowed", "The selected element value is not enabled by this package."));
        } else entry[key] = value[key];
      }
    }
    normalized[target] = entry;
  }
  return normalized;
}

function validateBreakpoint(value, capability, path, issues) {
  if (!isRecord(value) || !hasOnlyStringKeys(value)) {
    issues.push(issue(path, "layout_object_required", "Responsive overrides must be a plain object."));
    return null;
  }
  const normalized = {};
  for (const key of Object.keys(value)) {
    if (!RESPONSIVE_FIELDS.includes(key) || !capability.responsiveFields.includes(key)) {
      issues.push(issue(path + "." + key, "responsive_field_not_allowed", "This responsive field is not enabled by the package."));
      continue;
    }
    if (key === "flow") normalized.flow = validateFlow(value.flow, capability, path + ".flow", issues);
    if (key === "elements") normalized.elements = validateElements(value.elements, capability, path + ".elements", issues);
  }
  return normalized;
}

/**
 * Validate and detach a package-owned, flow-only layout value.
 * This helper remains isolated from Site Documents and renderers.
 */
export function validateProfessionalLayout(layout, capabilityInput) {
  const capabilityResult = validateProfessionalLayoutCapability(capabilityInput);
  if (!capabilityResult.ok) return { ok: false, layout: null, issues: capabilityResult.issues };
  const capability = capabilityResult.capability;
  const issues = [];
  if (!isRecord(layout) || !hasOnlyStringKeys(layout)) {
    return { ok: false, layout: null, issues: [issue("$layout", "layout_object_required", "A layout value must be a plain object.")] };
  }
  for (const key of Object.keys(layout)) {
    if (!ROOT_KEYS.has(key)) issues.push(issue("$layout." + key, "unknown_layout_key", "This layout field is not supported."));
  }
  if (layout.contractVersion !== 1) {
    issues.push(issue("$layout.contractVersion", "unsupported_layout_version", "Only layout contract version 1 is supported."));
  }
  const normalized = { contractVersion: 1 };
  if (own(layout, "flow")) normalized.flow = validateFlow(layout.flow, capability, "$layout.flow", issues);
  if (own(layout, "elements")) normalized.elements = validateElements(layout.elements, capability, "$layout.elements", issues);
  if (own(layout, "responsive")) {
    if (!isRecord(layout.responsive) || !hasOnlyStringKeys(layout.responsive)) {
      issues.push(issue("$layout.responsive", "layout_object_required", "Responsive overrides must be a plain object."));
    } else {
      normalized.responsive = {};
      for (const key of Object.keys(layout.responsive)) {
        if (!BREAKPOINTS.includes(key) || !capability.breakpoints.includes(key)) {
          issues.push(issue("$layout.responsive." + key, "breakpoint_not_allowed", "This breakpoint is not enabled by the package."));
        } else {
          normalized.responsive[key] = validateBreakpoint(layout.responsive[key], capability, "$layout.responsive." + key, issues);
        }
      }
    }
  }
  return issues.length ? { ok: false, layout: null, issues } : { ok: true, layout: normalized, issues: [] };
}


/**
 * Resolve desktop base values and breakpoint overrides into one detached
 * render-ready value. Mobile inherits tablet, then applies its own overrides.
 */
export function resolveProfessionalLayout(layoutInput, capabilityInput, breakpoint = "desktop") {
  if (!["desktop", "tablet", "mobile"].includes(breakpoint)) {
    return {
      ok: false,
      layout: null,
      issues: [issue("$breakpoint", "unsupported_layout_breakpoint", "Breakpoint must be desktop, tablet or mobile.")]
    };
  }
  const validation = validateProfessionalLayout(layoutInput, capabilityInput);
  if (!validation.ok) return validation;

  const effective = { contractVersion: 1 };
  if (validation.layout.flow) effective.flow = { ...validation.layout.flow };
  if (validation.layout.elements) {
    effective.elements = Object.fromEntries(
      Object.entries(validation.layout.elements).map(([target, value]) => [target, { ...value }])
    );
  }

  const inheritance = breakpoint === "desktop" ? [] : breakpoint === "tablet" ? ["tablet"] : ["tablet", "mobile"];
  for (const name of inheritance) {
    const override = validation.layout.responsive?.[name];
    if (!override) continue;
    if (override.flow) effective.flow = { ...(effective.flow || {}), ...override.flow };
    if (override.elements) {
      effective.elements = effective.elements || {};
      for (const [target, value] of Object.entries(override.elements)) {
        effective.elements[target] = { ...(effective.elements[target] || {}), ...value };
      }
    }
  }

  return { ok: true, layout: effective, issues: [] };
}
