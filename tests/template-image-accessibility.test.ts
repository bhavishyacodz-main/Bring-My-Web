import { describe, expect, it } from "vitest";
import { imagePlaceholderLabel } from "../src/features/templates/image-accessibility.js";

describe("template image placeholder accessibility", () => {
  it("identifies an empty BioStudio image slot and its intended content", () => {
    expect(imagePlaceholderLabel("Add photo", "Business introduction image"))
      .toBe("Add photo placeholder for Business introduction image");
  });

  it("gives SkillBridge course image slots a useful name without alt text", () => {
    expect(imagePlaceholderLabel("Add course image", "Foundation"))
      .toBe("Add course image placeholder for Foundation");
  });

  it("normalizes missing labels and whitespace without exposing asset identifiers", () => {
    expect(imagePlaceholderLabel("", "  ")).toBe("Image placeholder");
    expect(imagePlaceholderLabel(undefined, "  Mentor portrait  ")).toBe("Image placeholder for Mentor portrait");
  });
});
