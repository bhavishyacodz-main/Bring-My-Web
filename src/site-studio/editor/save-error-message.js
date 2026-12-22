export function getEditorSaveFailureMessage(reason, isBio) {
  const message = typeof reason?.message === "string" && reason.message
    ? reason.message
    : "Could not save your changes.";
  if (!isBio || /still in this editor/i.test(message)) return message;
  return message + " Your edits are still in this editor. Try saving again.";
}
