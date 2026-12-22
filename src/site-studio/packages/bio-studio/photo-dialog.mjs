// Native modal lifecycle; no image processing or upload behavior belongs here.
export function openPhotoDialog(dialog, initialFocus) {
  const previous = dialog.ownerDocument.activeElement;
  dialog.showModal();
  initialFocus?.focus({ preventScroll: true });
  return () => {
    if (dialog.open) dialog.close();
    if (previous?.isConnected && typeof previous.focus === "function") {
      previous.focus({ preventScroll: true });
    }
  };
}
