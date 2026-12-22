import { describe, expect, it } from "vitest";
import { getCollectionFieldDefault, getEnumOptionIndex, getNumericInputConstraints, resolveEnumOption, resolveEnumOptionAtIndex } from "@/features/templates/collection-field-controls";

describe("collection field controls", () => {
  it("preserves enum value types", () => {
    expect(resolveEnumOption(["draft", "published"], "published")).toBe("published");
    expect(resolveEnumOption([1, 2, 3], "2")).toBe(2);
    expect(resolveEnumOption([true, false], "false")).toBe(false);
    expect(resolveEnumOption(["one"], "missing")).toBeUndefined();
    expect(resolveEnumOption([null, {}], "null")).toBeUndefined();
  });
  it("preserves enum option identity when different primitive types share the same text", () => {
    const options = [1, "1", true, "true", false, "false"];
    expect(getEnumOptionIndex(options, 1)).toBe(0);
    expect(getEnumOptionIndex(options, "1")).toBe(1);
    expect(getEnumOptionIndex(options, true)).toBe(2);
    expect(getEnumOptionIndex(options, "true")).toBe(3);
    expect(resolveEnumOptionAtIndex(options, "0")).toBe(1);
    expect(resolveEnumOptionAtIndex(options, "1")).toBe("1");
    expect(resolveEnumOptionAtIndex(options, "2")).toBe(true);
    expect(resolveEnumOptionAtIndex(options, "3")).toBe("true");
    expect(resolveEnumOptionAtIndex(options, "99")).toBeUndefined();
    expect(resolveEnumOptionAtIndex(options, "1.5")).toBeUndefined();
    expect(resolveEnumOptionAtIndex(options, "-1")).toBeUndefined();
  });

  it("maps numeric schema bounds and increments to native input constraints", () => {
    expect(getNumericInputConstraints({ type: "number", minimum: 2, maximum: 12, multipleOf: 0.5 })).toEqual({ min: 2, max: 12, step: 0.5 });
    expect(getNumericInputConstraints({ type: "integer", minimum: 0 })).toEqual({ min: 0, max: undefined, step: 1 });
  });

  it("creates valid initial values for collection enum and constrained numeric fields", () => {
    expect(getCollectionFieldDefault({ type: "string", enum: ["draft", "published"] })).toBe("draft");
    expect(getCollectionFieldDefault({ type: "number", minimum: 2.5 })).toBe(2.5);
    expect(getCollectionFieldDefault({ type: "integer", minimum: 2.2 })).toBe(3);
    expect(getCollectionFieldDefault({ type: "number", minimum: 0.3, multipleOf: 0.2 })).toBe(0.4);
    expect(getCollectionFieldDefault({ type: "integer", minimum: 2.2, multipleOf: 2.5 })).toBe(5);
    expect(getCollectionFieldDefault({ type: "number", minimum: 2.1, maximum: 2.4, multipleOf: 0.2 })).toBe(2.2);
    expect(getCollectionFieldDefault({ type: "number", minimum: 2.1, maximum: 2.3, multipleOf: 0.5 })).toBeUndefined();
    expect(getCollectionFieldDefault({ type: "integer", minimum: 2, maximum: 4, multipleOf: 2.5 })).toBeUndefined();
    expect(getCollectionFieldDefault({ type: "number", maximum: -0.3, multipleOf: 0.2 })).toBe(-0.4);
    expect(getCollectionFieldDefault({ type: "number", minimum: -2, maximum: -1 })).toBe(-1);
    expect(getCollectionFieldDefault({ type: "number", minimum: 2, maximum: 1 })).toBeUndefined();
    expect(getCollectionFieldDefault({ type: "integer", maximum: -1, multipleOf: 2.5 })).toBe(-5);
    expect(getCollectionFieldDefault({ type: "integer", minimum: -1, maximum: 1, multipleOf: 1e100 })).toBe(0);
    expect(getCollectionFieldDefault({ type: "number", minimum: 0.30000000000000004, multipleOf: 0.1 })).toBe(0.4);
    expect(getCollectionFieldDefault({ type: "number", maximum: -0.30000000000000004, multipleOf: 0.1 })).toBe(-0.4);
    expect(getCollectionFieldDefault({ type: "boolean" })).toBe(false);
    expect(getCollectionFieldDefault({ type: "string" })).toBe("");
  });
  it("ignores malformed numeric constraints", () => {
    expect(getNumericInputConstraints({ type: "number", minimum: Number.NaN, maximum: Infinity, multipleOf: 0 })).toEqual({ min: undefined, max: undefined, step: undefined });
  });
});
