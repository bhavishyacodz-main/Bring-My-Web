import { describe, expect, it } from "vitest";
import { canReopenGuidedStudio } from "../src/site-studio/editor/guided-studio.js";

describe("Guided Studio reopening", () => {
  const available = { flowEnabled: true, bioCustomizing: false, flowPreview: false, introOpen: false, tourStep: 0, flowConflict: "" };

  it("allows reopening after setup was skipped or completed, regardless of checklist state or an open panel", () => {
    expect(canReopenGuidedStudio(available)).toBe(true);
  });

  it.each([
    ["non-flow template", { flowEnabled: false }],
    ["custom workspace", { bioCustomizing: true }],
    ["customer preview", { flowPreview: true }],
    ["intro dialog", { introOpen: true }],
    ["active tour", { tourStep: 1 }],
    ["draft conflict", { flowConflict: "current" }],
  ])("blocks reopening during %s", (_label, overrides) => {
    expect(canReopenGuidedStudio({ ...available, ...overrides })).toBe(false);
  });
});
