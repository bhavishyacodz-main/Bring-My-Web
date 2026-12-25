import { describe, expect, it } from "vitest";
import { classifyImageTransparency } from "@/features/templates/image-transparency.js";

function pixels(width: number, height: number, alphaAt: (x: number, y: number, width: number, height: number) => number) {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * 4;
      rgba[index] = 40;
      rgba[index + 1] = 80;
      rgba[index + 2] = 120;
      rgba[index + 3] = alphaAt(x, y, width, height);
    }
  }
  return rgba;
}

describe("image transparency classification", () => {
  it("recognizes a cutout with a transparent perimeter and opaque subject", () => {
    const data = pixels(20, 20, (x, y) => x >= 5 && x <= 14 && y >= 2 && y <= 18 ? 255 : 0);
    expect(classifyImageTransparency(data, 20, 20)).toBe("transparent");
  });

  it("recognizes an opaque photograph", () => {
    expect(classifyImageTransparency(pixels(20, 20, () => 255), 20, 20)).toBe("opaque");
  });

  it("does not mistake a few transparent pixels or soft edges for a cutout", () => {
    const data = pixels(20, 20, (x, y) => x === 0 && y === 0 ? 0 : x === 1 ? 180 : 255);
    expect(classifyImageTransparency(data, 20, 20)).toBe("unknown");
  });

  it("returns unknown for malformed samples instead of guessing", () => {
    expect(classifyImageTransparency(new Uint8Array(8), 2, 2)).toBe("unknown");
    expect(classifyImageTransparency(null, 2, 2)).toBe("unknown");
  });
});
