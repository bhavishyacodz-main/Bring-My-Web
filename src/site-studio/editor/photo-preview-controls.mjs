// Preview-only controls. The output canvas and crop geometry remain authoritative.
export function cropGuidesVisible({ adjustable, showGuides } = {}) {
  return adjustable === true && showGuides === true;
}

export function photoPinchZoom(startZoom, startDistance, distance, minZoom = 1, maxZoom = 3) {
  if (![startZoom, startDistance, distance, minZoom, maxZoom].every(Number.isFinite) || startDistance <= 0 || distance < 0 || minZoom <= 0 || maxZoom < minZoom) return null;
  return Math.max(minZoom, Math.min(maxZoom, startZoom * distance / startDistance));
}
