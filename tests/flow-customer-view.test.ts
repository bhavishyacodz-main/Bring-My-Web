import { describe, expect, it } from "vitest";
import { resolveCustomerPreviewDevice } from "@/site-studio/editor/flow-customer-view.js";

describe("customer preview device selection", () => {
  it.each(["desktop", "tablet", "mobile"] as const)("preserves explicit %s selection", (device) => {
    expect(resolveCustomerPreviewDevice(device, false)).toBe(device);
  });

  it("uses viewport width only for automatic selection", () => {
    expect(resolveCustomerPreviewDevice("auto", true)).toBe("mobile");
    expect(resolveCustomerPreviewDevice("auto", false)).toBe("desktop");
  });
});
