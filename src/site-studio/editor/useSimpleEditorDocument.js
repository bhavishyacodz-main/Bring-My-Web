import { useCallback, useState } from "react";
import { createSimpleEditorHistory } from "./simple-editor-history.js";

export function useSimpleEditorDocument(initialDocument, options = {}) {
  const { onChange, recoveredDocument } = options;
  const [controller] = useState(() => {
    const history = createSimpleEditorHistory(initialDocument, options);
    if (recoveredDocument) {
      history.setDocument(recoveredDocument);
    }
    return history;
  });
  const [, refresh] = useState(0);

  const run = useCallback((operation) => {
    const changed = operation();
    if (changed) {
      onChange?.(controller.getState());
      refresh((version) => version + 1);
    }
    return changed;
  }, [controller, onChange]);

  const setDocument = useCallback(
    (nextValue) => run(() => controller.setDocument(nextValue)),
    [controller, run]
  );
  const undo = useCallback(() => run(() => controller.undo()), [controller, run]);
  const redo = useCallback(() => run(() => controller.redo()), [controller, run]);
  const markSaved = useCallback((snapshot) => run(() => {
    controller.markSaved(snapshot);
    return true;
  }), [controller, run]);
  const reset = useCallback((nextDocument) => run(() => {
    controller.reset(nextDocument);
    return true;
  }), [controller, run]);

  return { ...controller.getState(), setDocument, undo, redo, markSaved, reset };
}
