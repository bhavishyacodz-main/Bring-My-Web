import { describe, expect, it } from "vitest";
import { TEMPLATE_PREVIEW_AUTO_MOBILE_BREAKPOINT, TEMPLATE_PREVIEW_DEVICE_WIDTHS } from "@/features/templates/template-preview-config";

describe("template preview device configuration", () => {
  it("uses stable desktop, tablet and mobile CSS viewport widths", () => {
    expect(TEMPLATE_PREVIEW_DEVICE_WIDTHS).toEqual({ desktop: 1200, tablet: 768, mobile: 390 });
  });
  it("keeps automatic mobile detection aligned with the gallery mobile breakpoint", () => {
    expect(TEMPLATE_PREVIEW_AUTO_MOBILE_BREAKPOINT).toBe(760);
  });
});
