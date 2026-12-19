import { describe, expect, it } from "vitest";
import { getCanvasAlignmentGuides } from "../src/features/templates/alignment-guides";
const edges = { top: false, right: false, bottom: false, left: false };

describe("canvas alignment guides", () => {
  it("aligns moved elements to nearby cross-section edges", () => {
    const result = getCanvasAlignmentGuides({ kind: "move", edges, moving: { left: 10, top: 10, width: 40, height: 20 }, siblings: [{ left: 58, top: 10, width: 40, height: 20 }], deltaX: 7, deltaY: 0, canvasLeft: 0, canvasTop: 0, scale: 1, tolerance: 8 });
    expect(result.deltaX).toBe(1); expect(result.x).toBe(58);
  });
  it("aligns live right and bottom resizing to the actual sibling edges", () => {
    const result = getCanvasAlignmentGuides({ kind: "resize", edges: { ...edges, right: true, bottom: true }, moving: { left: 10, top: 10, width: 40, height: 20 }, siblings: [{ left: 30, top: 10, width: 26, height: 28 }], deltaX: 5, deltaY: 5, canvasLeft: 0, canvasTop: 0, scale: 1, tolerance: 8 });
    expect(result.deltaX).toBe(1); expect(result.deltaY).toBe(-2); expect(result.x).toBe(56); expect(result.y).toBe(38);
  });
  it("doubles center-match pointer correction while preserving left/top opposite edges", () => {
    const result = getCanvasAlignmentGuides({ kind: "resize", edges: { ...edges, left: true, top: true }, moving: { left: 10, top: 10, width: 40, height: 20 }, siblings: [{ left: 2, top: 2, width: 40, height: 20 }], deltaX: -7, deltaY: -7, canvasLeft: 0, canvasTop: 0, scale: 1, tolerance: 8 });
    expect(result.deltaX).toBe(-2); expect(result.deltaY).toBe(-2); expect(result.x).toBe(22); expect(result.y).toBe(12);
  });
  it("omits distant guides and inactive resize axes", () => {
    const result = getCanvasAlignmentGuides({ kind: "resize", edges: { ...edges, right: true }, moving: { left: 10, top: 10, width: 40, height: 20 }, siblings: [{ left: 100, top: 100, width: 40, height: 20 }], deltaX: 0, deltaY: 0, canvasLeft: 0, canvasTop: 0, scale: 1 });
    expect(result.deltaX).toBeNull(); expect(result.deltaY).toBeNull(); expect(result.x).toBeNull(); expect(result.y).toBeNull();
  });
  it("uses a safe scale fallback without inventing a nearby match", () => {
    const result = getCanvasAlignmentGuides({ kind: "move", edges, moving: { left: 10, top: 10, width: 40, height: 20 }, siblings: [{ left: 60, top: 10, width: 40, height: 20 }], deltaX: 0, deltaY: 0, canvasLeft: 0, canvasTop: 0, scale: 0 });
    expect(result.deltaX).toBeNull(); expect(result.x).toBeNull();
  });
});
