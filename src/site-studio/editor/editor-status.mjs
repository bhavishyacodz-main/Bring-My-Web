/** Presentation only: never authorize saving, publishing, or recovery. */
export function editorStatusState({ uploading, saving, conflict, error, offline, dirty } = {}) {
  if (uploading) return "uploading";
  if (saving) return "saving";
  if (conflict || error) return "attention";
  if (offline) return "offline";
  if (dirty) return "unsaved";
  return "saved";
}

export function layoutSelectionLabel(designs, activeId) {
  const index = designs.findIndex(item => item.id === activeId);
  return index < 0 ? (activeId ? "Custom layout" : "Choose a layout") : `Layout ${index + 1} of ${designs.length}`;
}
