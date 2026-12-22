// Preview-only controls. The output canvas and crop geometry remain authoritative.
export function cropGuidesVisible({ adjustable, showGuides } = {}) {
  return adjustable === true && showGuides === true;
}

export function photoPinchZoom(startZoom, startDistance, distance) {
  if (!Number.isFinite(startZoom) || !Number.isFinite(startDistance) || !Number.isFinite(distance) || startDistance <= 0 || distance < 0) return null;
  return Math.max(1, Math.min(3, startZoom * distance / startDistance));
}
