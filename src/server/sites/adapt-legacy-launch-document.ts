import type { SiteDocument, TemplatePackage } from "@/features/templates/template-types";

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Upgrade only the known 1.0.0 -> 1.1.1 launch-template document shape.
 * Existing values always win; defaults are copied only for fields introduced
 * by the newer package. The returned document is an in-memory view and is
 * never persisted by this helper.
 */
export function adaptLegacyLaunchDocument(
  value: unknown,
  storedTemplateVersion: string,
  storedSchemaVersion: number,
  template: TemplatePackage,
): SiteDocument | null {
  if (storedTemplateVersion === template.manifest.version &&
      storedSchemaVersion === template.manifest.documentSchemaVersion) {
    return value as SiteDocument;
  }
  if (storedTemplateVersion !== "1.0.0" || storedSchemaVersion !== 1 ||
      template.manifest.version !== "1.1.1" ||
      template.manifest.documentSchemaVersion !== 2 || !isRecord(value)) {
    return null;
  }

  const document = JSON.parse(JSON.stringify(value)) as JsonRecord;
  const defaults = template.defaultDocument as unknown as JsonRecord;
  if (!Array.isArray(document.sections) || !Array.isArray(defaults.sections)) return null;

  const defaultSections = defaults.sections.filter(isRecord);
  const currentSections = document.sections.filter(isRecord);
  const byType = new Map(currentSections.map((section) => [section.type, section]));

  for (const defaultSection of defaultSections) {
    const sectionType = defaultSection.type;
    const current = byType.get(sectionType);
    if (!current) {
      const schema = template.schema.sections.find((entry) => entry.type === sectionType);
      if (schema?.required) {
        const copy = JSON.parse(JSON.stringify(defaultSection)) as JsonRecord;
        document.sections.push(copy);
        byType.set(sectionType, copy);
      }
      continue;
    }

    const currentProps = isRecord(current.props) ? current.props : {};
    const defaultProps = isRecord(defaultSection.props) ? defaultSection.props : {};
    const mergedProps: JsonRecord = { ...JSON.parse(JSON.stringify(defaultProps)), ...currentProps };
    for (const [key, defaultValue] of Object.entries(defaultProps)) {
      const currentValue = currentProps[key];
      if (!Array.isArray(defaultValue) || !Array.isArray(currentValue)) continue;
      const defaultsById = new Map(defaultValue.filter(isRecord).map((item) => [item.id, item]));
      mergedProps[key] = currentValue.map((item) => {
        if (!isRecord(item) || typeof item.id !== "string") return item;
        const fallback = defaultsById.get(item.id);
        return fallback ? { ...JSON.parse(JSON.stringify(fallback)), ...item } : item;
      });
    }
    current.props = mergedProps;
  }

  for (const key of ["site", "registration", "metadata"] as const) {
    const existing = isRecord(document[key]) ? document[key] : {};
    const fallback = isRecord(defaults[key]) ? defaults[key] : {};
    document[key] = { ...JSON.parse(JSON.stringify(fallback)), ...existing };
  }

  return document as unknown as SiteDocument;
}
