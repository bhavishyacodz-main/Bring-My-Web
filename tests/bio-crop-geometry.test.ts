import { describe, expect, it } from "vitest";
import { bioFrameRatio, cropGeometry, MAX_CROP_SOURCE_DIMENSION, photoFramePlan } from "@/site-studio/packages/bio-studio/crop-geometry.js";

describe("BioStudio crop geometry", () => {
  it("keeps crop output constrained to the real target aspect ratio", () => {
    const portrait = photoFramePlan(1200, 1800, 3 / 4, 1, .5, .5, 0, "fill", 1600);
    const landscape = photoFramePlan(1800, 1200, 16 / 9, 1, .5, .5, 0, "fill", 1600);
    expect(portrait.outputWidth / portrait.outputHeight).toBeCloseTo(3 / 4, 3);
    expect(landscape.outputWidth / landscape.outputHeight).toBeCloseTo(16 / 9, 3);
  });
  it("bounds source dimensions before canvas geometry is calculated", () => {
    expect(() => cropGeometry(MAX_CROP_SOURCE_DIMENSION + 1, 1, 1)).toThrow(/oversized/i);
    expect(() => cropGeometry(10000, 5000, 1)).toThrow(/oversized/i);
  });

  it("uses a unique section id when multiple sections share a type", () => {
    const document = {
      metadata: { bioDesign: { products: "bento" } },
      sections: [
        { id: "products-main", type: "products", props: { layoutVariant: "grid", items: [] } },
        { id: "products-featured", type: "products", props: { layoutVariant: "featured", items: [{ id: "featured-item" }, { id: "other-item" }] } },
      ],
    };
    expect(bioFrameRatio(document, "products", "props.items.@featured-item.assetId", "products-featured")).toBe(16 / 9);
    expect(bioFrameRatio(document, "products", "props.items.@featured-item.assetId", "products-main")).toBe(1);
    expect(bioFrameRatio(document, "products", "props.items.@featured-item.assetId")).toBe(1);
  });

  it("detects the featured item from its stable item id, not array position in a path guess", () => {
    const document = {
      metadata: { bioDesign: { products: "bento" } },
      sections: [{ id: "products", type: "products", props: { items: [{ id: "first" }, { id: "second" }] } }],
    };
    expect(bioFrameRatio(document, "products", "props.items.@first.assetId", "products")).toBe(16 / 9);
    expect(bioFrameRatio(document, "products", "props.items.@second.assetId", "products")).toBe(1);
  });

  it("Fit mode ignores crop-only zoom and position values", () => {
    const plan = photoFramePlan(4000, 2000, 1, 99, -5, 8, 0, "fit", 1200);
    expect(plan.outputWidth).toBe(1200);
    expect(plan.outputHeight).toBe(1200);
    expect(plan.scaleX).toBe(plan.scaleY);
    expect(plan.offsetY).toBeGreaterThan(0);
  });

  it("keeps the hero export profile up to 1920px without upscaling a smaller source", () => {
    const large = photoFramePlan(4000, 2000, 16 / 9, 1, 0.5, 0.5, 0, "fill", 1920);
    expect(large.outputWidth).toBe(1920);
    expect(large.outputHeight).toBe(1080);
    const small = photoFramePlan(800, 400, 16 / 9, 1, 0.5, 0.5, 0, "fill", 1920);
    expect(small.outputWidth).toBeLessThanOrEqual(800);
    expect(small.outputHeight).toBeLessThanOrEqual(400);
  });

  it("Fit mode supports proportional shrinking without cropping or stretching", () => {
    const plan = photoFramePlan(1600, 900, 16 / 9, 0.5, 0.5, 0.5, 0, "fit", 1200);
    expect(plan.outputWidth).toBe(1200);
    expect(plan.outputHeight).toBe(675);
    expect(plan.scaleX).toBe(plan.scaleY);
    expect(plan.scaleX).toBeCloseTo(0.375);
    expect(plan.offsetX).toBeGreaterThan(0);
    expect(plan.offsetY).toBeGreaterThan(0);
  });

  it("Fill mode validates crop-only zoom and position values", () => {
    expect(() => photoFramePlan(1000, 1000, 1, 4, .5, .5, 0, "fill", 1200)).toThrow(/geometry/i);
    expect(() => photoFramePlan(1000, 1000, 1, 1, -1, .5, 0, "fill", 1200)).toThrow(/geometry/i);
  });

  it("uses a uniform scale after integer output rounding", () => {
    const plan = photoFramePlan(1000, 1000, 16 / 9, 1, .5, .5, 0, "fill", 1200);
    expect(plan.scaleX).toBe(plan.scaleY);
    expect(plan.outputWidth).toBeLessThanOrEqual(1200);
    expect(plan.outputHeight).toBeLessThanOrEqual(1200);
  });
});
