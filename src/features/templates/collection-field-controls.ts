type Primitive = string | number | boolean;

export function resolveEnumOption(options: readonly unknown[], rawValue: string): Primitive | undefined {
  return options.find((option): option is Primitive =>
    (typeof option === "string" || typeof option === "number" || typeof option === "boolean") &&
    String(option) === rawValue,
  );
}

export interface NumericInputSchema {
  type?: string;
  minimum?: unknown;
  maximum?: unknown;
  multipleOf?: unknown;
  maxLength?: unknown;
}

export function parseNumericInput(rawValue: string, schema: NumericInputSchema): number | undefined {
  const trimmed = rawValue.trim();
  if (!trimmed) return undefined;
  const value = Number(trimmed);
  if (!Number.isFinite(value)) return undefined;
  if (schema.type === "integer" && !Number.isInteger(value)) return undefined;
  if (typeof schema.minimum === "number" && Number.isFinite(schema.minimum) && value < schema.minimum) return undefined;
  if (typeof schema.maximum === "number" && Number.isFinite(schema.maximum) && value > schema.maximum) return undefined;
  if (typeof schema.multipleOf === "number" && Number.isFinite(schema.multipleOf) && schema.multipleOf > 0) {
    const quotient = value / schema.multipleOf;
    if (Math.abs(quotient - Math.round(quotient)) > 1e-9) return undefined;
  }
  return value;
}

export function getNumericInputConstraints(schema: NumericInputSchema): { min?: number; max?: number; step?: number } {
  const min = typeof schema.minimum === "number" && Number.isFinite(schema.minimum) ? schema.minimum : undefined;
  const max = typeof schema.maximum === "number" && Number.isFinite(schema.maximum) ? schema.maximum : undefined;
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

export function getEnumOptionIndex(options: readonly unknown[], selectedValue: unknown): number {
  return options.findIndex((option) =>
    (typeof option === "string" || typeof option === "number" || typeof option === "boolean") &&
    option === selectedValue,
  );
}

export function resolveEnumOptionAtIndex(options: readonly unknown[], rawIndex: string): Primitive | undefined {
  if (!/^(0|[1-9][0-9]*)$/.test(rawIndex)) return undefined;
  const index = Number(rawIndex);
  if (!Number.isSafeInteger(index) || index >= options.length) return undefined;
  const option = options[index];
  return typeof option === "string" || typeof option === "number" || typeof option === "boolean"
    ? option : undefined;
}
