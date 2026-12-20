import { describe, expect, it } from "vitest";
import { getNumericInputConstraints, resolveEnumOption } from "@/features/templates/collection-field-controls";

describe("collection field controls", () => {
  it("preserves enum value types", () => {
    expect(resolveEnumOption(["draft", "published"], "published")).toBe("published");
    expect(resolveEnumOption([1, 2, 3], "2")).toBe(2);
    expect(resolveEnumOption([true, false], "false")).toBe(false);
    expect(resolveEnumOption(["one"], "missing")).toBeUndefined();
    expect(resolveEnumOption([null, {}], "null")).toBeUndefined();
  });
  it("maps numeric schema bounds and increments to native input constraints", () => {
    expect(getNumericInputConstraints({ type: "number", minimum: 2, maximum: 12, multipleOf: 0.5 })).toEqual({ min: 2, max: 12, step: 0.5 });
    expect(getNumericInputConstraints({ type: "integer", minimum: 0 })).toEqual({ min: 0, max: undefined, step: 1 });
  });
  it("ignores malformed numeric constraints", () => {
    expect(getNumericInputConstraints({ type: "number", minimum: Number.NaN, maximum: Infinity, multipleOf: 0 })).toEqual({ min: undefined, max: undefined, step: undefined });
  });
});
