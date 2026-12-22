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

function decimalScale(value: number): number {
  const [mantissa, exponentText] = value.toString().toLowerCase().split("e");
  const fractionDigits = mantissa.split(".")[1]?.length ?? 0;
  const exponent = Number(exponentText ?? 0);
  return 10 ** Math.max(0, Math.min(12, fractionDigits - exponent));
}

function greatestCommonDivisor(left: number, right: number): number {
  let a = Math.abs(left);
  let b = Math.abs(right);
  while (b) [a, b] = [b, a % b];
  return a || 1;
}

export function getCollectionFieldDefault(schema: {
  type?: string;
  enum?: readonly unknown[];
  minimum?: unknown;
  maximum?: unknown;
  multipleOf?: unknown;
}): Primitive | undefined {
  const firstEnumValue = schema.enum?.find((value): value is Primitive =>
    typeof value === "string" || typeof value === "number" || typeof value === "boolean",
  );
  if (firstEnumValue !== undefined) return firstEnumValue;
  if (schema.type === "boolean") return false;
  if (schema.type === "number" || schema.type === "integer") {
    const minimum = typeof schema.minimum === "number" && Number.isFinite(schema.minimum) ? schema.minimum : undefined;
    const maximum = typeof schema.maximum === "number" && Number.isFinite(schema.maximum) ? schema.maximum : undefined;
    const step = typeof schema.multipleOf === "number" && Number.isFinite(schema.multipleOf) && schema.multipleOf > 0
      ? schema.multipleOf : undefined;

    if ((minimum === undefined || minimum <= 0) && (maximum === undefined || maximum >= 0)) return 0;

    if (schema.type === "integer") {
      let integerStep = 1;
      if (step !== undefined) {
        const scale = decimalScale(step);
        const scaledStep = Math.round(step * scale);
        if (!Number.isSafeInteger(scaledStep) || !Number.isSafeInteger(scale)) return undefined;
        integerStep = scaledStep / greatestCommonDivisor(scaledStep, scale);
        if (!Number.isSafeInteger(integerStep) || integerStep <= 0) return undefined;
      }
      const candidate = minimum === undefined && maximum !== undefined && maximum < 0
        ? Math.floor(maximum / integerStep) * integerStep
        : Math.ceil((minimum ?? 0) / integerStep) * integerStep;
      if (!Number.isSafeInteger(candidate) || (minimum !== undefined && candidate < minimum) ||
          (maximum !== undefined && candidate > maximum)) return undefined;
      return candidate;
    }

    if (step === undefined) {
      const candidate = Math.min(maximum ?? Number.POSITIVE_INFINITY, Math.max(minimum ?? Number.NEGATIVE_INFINITY, 0));
      if ((minimum !== undefined && candidate < minimum) || (maximum !== undefined && candidate > maximum)) return undefined;
      return Number(candidate.toPrecision(12));
    }

    let candidate = minimum === undefined && maximum !== undefined && maximum < 0
      ? Math.floor(maximum / step + 1e-12) * step
      : Math.ceil(((minimum ?? 0) / step) - 1e-12) * step;
    let normalized = Number(candidate.toPrecision(12));
    if (minimum !== undefined && normalized < minimum) {
      candidate += step;
      normalized = Number(candidate.toPrecision(12));
    }
    if (minimum === undefined && maximum !== undefined && normalized > maximum) {
      candidate -= step;
      normalized = Number(candidate.toPrecision(12));
    }
    if (!Number.isFinite(normalized) || (minimum !== undefined && normalized < minimum) ||
        (maximum !== undefined && normalized > maximum)) return undefined;
    return normalized;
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
