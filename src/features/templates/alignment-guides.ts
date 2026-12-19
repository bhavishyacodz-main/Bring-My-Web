export type CanvasAlignmentRect = { left: number; top: number; width: number; height: number };
export type CanvasAlignmentGuides = { x: number | null; y: number | null; deltaX: number | null; deltaY: number | null };
type CanvasAlignmentInput = {
  kind: "move" | "resize";
  edges: { top: boolean; right: boolean; bottom: boolean; left: boolean };
  moving: CanvasAlignmentRect;
  siblings: CanvasAlignmentRect[];
  deltaX: number;
  deltaY: number;
  canvasLeft: number;
  canvasTop: number;
  scale: number;
  tolerance?: number;
};

export function getCanvasAlignmentGuides(input: CanvasAlignmentInput): CanvasAlignmentGuides {
  const { moving, edges } = input;
  const tolerance = input.tolerance ?? 8;
  const scale = Number.isFinite(input.scale) && input.scale > 0 ? input.scale : 1;
  const left = moving.left + (input.kind === "move" || edges.left ? input.deltaX : 0);
  const top = moving.top + (input.kind === "move" || edges.top ? input.deltaY : 0);
  const width = moving.width + (input.kind === "resize" ? (edges.left ? -input.deltaX : edges.right ? input.deltaX : 0) : 0);
  const height = moving.height + (input.kind === "resize" ? (edges.top ? -input.deltaY : edges.bottom ? input.deltaY : 0) : 0);
  const right = left + width;
  const bottom = top + height;
  const centerX = left + width / 2;
  const centerY = top + height / 2;
  let deltaX: number | null = null;
  let deltaY: number | null = null;
  if (input.kind === "move" || edges.left || edges.right) {
    for (const sibling of input.siblings) {
      const candidates = input.kind === "move"
        ? [sibling.left - left, sibling.left + sibling.width - right, sibling.left + sibling.width / 2 - centerX]
        : [edges.left ? sibling.left - left : sibling.left + sibling.width - right, sibling.left + sibling.width / 2 - centerX];
      for (const candidate of candidates) if (Math.abs(candidate) <= tolerance && (deltaX === null || Math.abs(candidate) < Math.abs(deltaX))) deltaX = candidate;
    }
  }
  if (input.kind === "move" || edges.top || edges.bottom) {
    for (const sibling of input.siblings) {
      const candidates = input.kind === "move"
        ? [sibling.top - top, sibling.top + sibling.height - bottom, sibling.top + sibling.height / 2 - centerY]
        : [edges.top ? sibling.top - top : sibling.top + sibling.height - bottom, sibling.top + sibling.height / 2 - centerY];
      for (const candidate of candidates) if (Math.abs(candidate) <= tolerance && (deltaY === null || Math.abs(candidate) < Math.abs(deltaY))) deltaY = candidate;
    }
  }
  return { x: deltaX === null ? null : (left + deltaX - input.canvasLeft) / scale, y: deltaY === null ? null : (top + deltaY - input.canvasTop) / scale, deltaX, deltaY };
}
