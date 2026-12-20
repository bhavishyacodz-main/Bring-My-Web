type Primitive = string | number | boolean;

export function resolveEnumOption(options: readonly unknown[], rawValue: string): Primitive | undefined {
  return options.find((option): option is Primitive =>
    (typeof option === "string" || typeof option === "number" || typeof option === "boolean") &&
    String(option) === rawValue,
  );
}

export function getNumericInputConstraints(schema: {
  type?: string; minimum?: unknown; maximum?: unknown; multipleOf?: unknown; maxLength?: unknown;
}): { min?: number; max?: number; step?: number } {
  const min = typeof schema.minimum === "number" && Number.isFinite(schema.minimum) ? schema.minimum : undefined;
  const max = typeof schema.maximum === "number" && Number.isFinite(schema.maximum)
    ? schema.maximum
    : typeof schema.maxLength === "number" && Number.isFinite(schema.maxLength) ? schema.maxLength : undefined;
  const step = typeof schema.multipleOf === "number" && Number.isFinite(schema.multipleOf) && schema.multipleOf > 0
    ? schema.multipleOf : schema.type === "integer" ? 1 : undefined;
  return { min, max, step };
}

export function getCollectionFieldDefault(schema: {
  type?: string;
  enum?: readonly unknown[];
  minimum?: unknown;
  multipleOf?: unknown;
}): Primitive {
  const firstEnumValue = schema.enum?.find((value): value is Primitive =>
    typeof value === "string" || typeof value === "number" || typeof value === "boolean",
  );
  if (firstEnumValue !== undefined) return firstEnumValue;
  if (schema.type === "boolean") return false;
  if (schema.type === "number" || schema.type === "integer") {
    const minimum = typeof schema.minimum === "number" && Number.isFinite(schema.minimum) ? schema.minimum : 0;
    const step = typeof schema.multipleOf === "number" && Number.isFinite(schema.multipleOf) && schema.multipleOf > 0
      ? schema.multipleOf
      : schema.type === "integer" ? 1 : undefined;
    const value = step ? Math.ceil((minimum - Number.EPSILON) / step) * step : minimum;
    return schema.type === "integer" ? Math.ceil(value) : Number(value.toPrecision(12));
  }
  return "";
}
