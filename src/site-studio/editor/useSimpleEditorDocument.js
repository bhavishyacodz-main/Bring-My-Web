import { useCallback, useRef, useState } from "react";
import { createSimpleEditorHistory } from "./simple-editor-history.js";

export function useSimpleEditorDocument(initialDocument, options = {}) {
  const controllerRef = useRef(null);
  if (!controllerRef.current) {
    controllerRef.current = createSimpleEditorHistory(initialDocument, options);
    if(options.recoveredDocument)controllerRef.current.setDocument(options.recoveredDocument);
  }
  const changeRef=useRef(options.onChange);changeRef.current=options.onChange;
  const [, refresh] = useState(0);

  const run = useCallback((operation) => {
    const changed = operation();
    if (changed) { changeRef.current?.(controllerRef.current.getState()); refresh((version) => version + 1); }
    return changed;
  }, []);

  const setDocument = useCallback((nextValue) => run(() => controllerRef.current.setDocument(nextValue)), [run]);
  const undo = useCallback(() => run(() => controllerRef.current.undo()), [run]);
  const redo = useCallback(() => run(() => controllerRef.current.redo()), [run]);
  const markSaved = useCallback((snapshot) => run(() => {
    controllerRef.current.markSaved(snapshot);
    return true;
  }), [run]);
  const reset = useCallback((nextDocument) => run(() => {
    controllerRef.current.reset(nextDocument);
    return true;
  }), [run]);

  return { ...controllerRef.current.getState(), setDocument, undo, redo, markSaved, reset };
}
