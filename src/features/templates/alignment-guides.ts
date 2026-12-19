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
  let bestX: { pointerDelta: number; guide: number } | null = null;
  let bestY: { pointerDelta: number; guide: number } | null = null;
  for (const sibling of input.siblings) {
    const siblingRight = sibling.left + sibling.width;
    const siblingBottom = sibling.top + sibling.height;
    const siblingCenterX = sibling.left + sibling.width / 2;
    const siblingCenterY = sibling.top + sibling.height / 2;
    const xCandidates = input.kind === "move"
      ? [{ pointerDelta: sibling.left - left, guide: sibling.left }, { pointerDelta: siblingRight - right, guide: siblingRight }, { pointerDelta: siblingCenterX - centerX, guide: siblingCenterX }]
      : edges.left
        ? [{ pointerDelta: sibling.left - left, guide: sibling.left }, { pointerDelta: 2 * (siblingCenterX - centerX), guide: siblingCenterX }]
        : edges.right
          ? [{ pointerDelta: siblingRight - right, guide: siblingRight }, { pointerDelta: 2 * (siblingCenterX - centerX), guide: siblingCenterX }]
          : [];
    const yCandidates = input.kind === "move"
      ? [{ pointerDelta: sibling.top - top, guide: sibling.top }, { pointerDelta: siblingBottom - bottom, guide: siblingBottom }, { pointerDelta: siblingCenterY - centerY, guide: siblingCenterY }]
      : edges.top
        ? [{ pointerDelta: sibling.top - top, guide: sibling.top }, { pointerDelta: 2 * (siblingCenterY - centerY), guide: siblingCenterY }]
        : edges.bottom
          ? [{ pointerDelta: siblingBottom - bottom, guide: siblingBottom }, { pointerDelta: 2 * (siblingCenterY - centerY), guide: siblingCenterY }]
          : [];
    for (const candidate of xCandidates) if (Math.abs(candidate.pointerDelta) <= tolerance && (!bestX || Math.abs(candidate.pointerDelta) < Math.abs(bestX.pointerDelta))) bestX = candidate;
    for (const candidate of yCandidates) if (Math.abs(candidate.pointerDelta) <= tolerance && (!bestY || Math.abs(candidate.pointerDelta) < Math.abs(bestY.pointerDelta))) bestY = candidate;
  }
  return {
    x: bestX ? (bestX.guide - input.canvasLeft) / scale : null,
    y: bestY ? (bestY.guide - input.canvasTop) / scale : null,
    deltaX: bestX?.pointerDelta ?? null,
    deltaY: bestY?.pointerDelta ?? null
  };
}
