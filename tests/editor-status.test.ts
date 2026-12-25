import { describe, expect, it } from "vitest";
import { layoutSelectionLabel } from "../src/site-studio/editor/editor-status.mjs";

describe("layout selection labels", () => {
  const designs = [{ id: "split" }, { id: "centered" }];

  it("labels a registered layout by its position", () => {
    expect(layoutSelectionLabel(designs, "split")).toBe("Layout 1 of 2");
  });

  it("identifies an unsupported or customized saved layout as Custom layout", () => {
    expect(layoutSelectionLabel(designs, "legacy-custom-layout")).toBe("Custom layout");
  });

  it("asks customers to choose a layout when no layout is selected", () => {
    expect(layoutSelectionLabel(designs, "")).toBe("Choose a layout");
  });
});
