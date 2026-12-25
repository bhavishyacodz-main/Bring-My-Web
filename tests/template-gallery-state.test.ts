import { describe, expect, it } from "vitest";
import { getTemplateGallerySiteLifecycle, getTemplateGallerySiteLifecycleLabel } from "@/features/templates/template-gallery-state";

describe("template gallery website lifecycle", () => {
  it("prioritizes deletion requests", () => {
    const site = { status: "published", deletion: { requestedAt: "2026-12-25T00:00:00Z", graceUntil: "2027-01-01T00:00:00Z" } };
    expect(getTemplateGallerySiteLifecycle(site)).toBe("deletion-pending");
    expect(getTemplateGallerySiteLifecycleLabel(site)).toBe("Deletion requested");
  });
  it.each([
    ["published", "published", "Published website"],
    ["draft", "draft", "Private draft"],
    ["expired", "expired", "Publishing expired"],
    ["unknown", "unknown", "Website status unavailable"],
  ])("labels %s website state", (status, lifecycle, label) => {
    const site = { status, deletion: undefined };
    expect(getTemplateGallerySiteLifecycle(site)).toBe(lifecycle);
    expect(getTemplateGallerySiteLifecycleLabel(site)).toBe(label);
  });
});
