import { describe, expect, it } from "vitest";
import { imagePlaceholderLabel } from "../src/features/templates/image-accessibility.js";
import { readFileSync } from "node:fs";
import { recoverSampleImage } from "../src/features/templates/sample-preview.js";

describe("template image placeholder accessibility", () => {
  it("identifies an empty BioStudio image slot and its intended content", () => {
    expect(imagePlaceholderLabel("Add photo", "Business introduction image"))
      .toBe("Add photo placeholder for Business introduction image");
  });

  it("gives SkillBridge course image slots a useful name without alt text", () => {
    expect(imagePlaceholderLabel("Add course image", "Foundation"))
      .toBe("Add course image placeholder for Foundation");
  });


  it("reports whether a failed sample image has a usable fallback", () => {
    const sampleTarget = { getAttribute: () => "/broken-sample.svg", src: "" };
    expect(recoverSampleImage({ currentTarget: sampleTarget }, "__bmw_sample_shop-product")).toBe(true);
    expect(sampleTarget.src).toBe("/sample-content/shop-product.svg");
    const customerTarget = { getAttribute: () => "/broken-customer-image", src: "" };
    expect(recoverSampleImage({ currentTarget: customerTarget }, "customer-asset-id")).toBe(false);
  });

  it("renders actionable fallbacks instead of broken BioStudio and SkillBridge images", () => {
    const bio = readFileSync("src/features/templates/packages/bio-studio/v1/Template.jsx", "utf8");
    const skill = readFileSync("src/features/templates/packages/skillbridge-education/v1/Template.jsx", "utf8");
    expect(bio).toContain('if(!recoverSampleImage(event,id))setFailedSource(src)');
    expect(bio).toContain("Image unavailable · Replace photo");
    expect(skill).toContain('if(!recoverSampleImage(event,assetId))setFailedSource(src)');
    expect(skill).toContain("Image unavailable · Replace image");
    expect(skill).toContain("function LogoImage(");
    expect(skill).toContain("function CarouselImage(");
  });

  it("normalizes missing labels and whitespace without exposing asset identifiers", () => {
    expect(imagePlaceholderLabel("", "  ")).toBe("Image placeholder");
    expect(imagePlaceholderLabel(undefined, "  Mentor portrait  ")).toBe("Image placeholder for Mentor portrait");
  });
});
