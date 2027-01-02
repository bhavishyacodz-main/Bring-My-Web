import { describe, expect, it } from "vitest";
import { cropGuidesVisible, photoPinchZoom } from "@/site-studio/editor/photo-preview-controls.mjs";

describe("Image Studio crop controls", () => {
  it("shows crop guides only while an image is adjustable and guides are enabled", () => {
    expect(cropGuidesVisible({ adjustable: true, showGuides: true })).toBe(true);
    expect(cropGuidesVisible({ adjustable: false, showGuides: true })).toBe(false);
    expect(cropGuidesVisible({ adjustable: true, showGuides: false })).toBe(false);
  });
  it("keeps the default fill range", () => {
    expect(photoPinchZoom(1, 100, 200)).toBe(2);
    expect(photoPinchZoom(2.8, 100, 200)).toBe(3);
  });

  it("respects the smaller fit-mode range", () => {
    expect(photoPinchZoom(0.75, 100, 50, 0.5, 1)).toBe(0.5);
    expect(photoPinchZoom(0.75, 100, 150, 0.5, 1)).toBe(1);
  });

  it("rejects invalid pinch bounds", () => {
    expect(photoPinchZoom(1, 0, 10)).toBeNull();
    expect(photoPinchZoom(1, 100, 100, 2, 1)).toBeNull();
  });
});
