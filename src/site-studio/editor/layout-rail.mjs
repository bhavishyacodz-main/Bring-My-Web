// Keyboard browsing changes only the transient layout preview, never the draft.
export function layoutBrowseOffset(designs, fromId, key) {
  const index = designs.findIndex(design => design.id === fromId);
  if (index < 0) return null;
  switch (key) {
    case "ArrowLeft": return -1;
    case "ArrowRight": return 1;
    case "Home": return 0 - index;
    case "End": return designs.length - 1 - index;
    default: return null;
  }
}
