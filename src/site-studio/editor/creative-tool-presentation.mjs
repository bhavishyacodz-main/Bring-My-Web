// Presentation helpers: no document mutations or publishing decisions.
export function layoutBrowseTarget(designs, activeId, direction) {
  if (!Array.isArray(designs) || !Number.isInteger(direction) || direction === 0) return null;
  const index = designs.findIndex(item => item.id === activeId);
  if (index < 0) return null;
  return designs[index + direction]?.id ?? null;
}

export function itemPhotoState(item, assetUrls) {
  if (!item?.assetId) return "missing";
  return typeof assetUrls?.[item.assetId] === "string" && assetUrls[item.assetId].trim() ? "available" : "unavailable";
}

export function filterCreativeItems(items, filter, assetUrls) {
  if (filter === "missing-photo") return items.filter(item => itemPhotoState(item, assetUrls) === "missing");
  if (filter === "photo-unavailable") return items.filter(item => itemPhotoState(item, assetUrls) === "unavailable");
  if (filter === "missing-description") return items.filter(item => typeof item.description !== "string" || !item.description.trim());
  return items;
}

export function selectedPaletteLabel(palettes, id) {
  const palette = Object.hasOwn(palettes || {}, id) ? palettes[id] : null;
  return typeof palette?.label === "string" && palette.label.trim() ? palette.label : "Current custom look";
}
