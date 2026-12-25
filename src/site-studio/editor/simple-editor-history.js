const cloneJson = (value) => JSON.parse(JSON.stringify(value));
const serialize = (value) => {
  const result = JSON.stringify(value);
  if (typeof result !== "string") throw new TypeError("Simple Editing documents must be JSON-serializable.");
  return result;
};

/** @template T @param {T} initialDocument @param {{ limit?: number }} [options] */
export function createSimpleEditorHistory(initialDocument, options = {}) {
  const limit = Number.isInteger(options.limit) && options.limit > 0 ? Math.min(options.limit, 200) : 50;
  /** @type {T} */
  let document = cloneJson(initialDocument);
  let savedSnapshot = serialize(initialDocument);
  let past = [];
  let future = [];

  const getState = () => ({
    document,
    // Expose a detached snapshot so readiness UI can distinguish edits in
    // this tab from values acknowledged by the account save operation.
    savedDocument: JSON.parse(savedSnapshot),
    isDirty: serialize(document) !== savedSnapshot,
    canUndo: past.length > 0,
    canRedo: future.length > 0,
    undoCount: past.length,
    redoCount: future.length
  });

  /** @param {T | ((current: T) => T)} nextValue */
  const setDocument = (nextValue) => {
    // Updaters receive a detached snapshot so accidental in-place edits cannot
    // mutate the live document before history captures its previous state.
    const currentSnapshot = serialize(document);
    const nextDocument = typeof nextValue === "function" ? nextValue(cloneJson(document)) : nextValue;
    const nextSnapshot = serialize(nextDocument);
    if (nextSnapshot === currentSnapshot) return false;
    // Reuse the JSON already produced for equality. Parse separate objects so
    // undo history and the live draft remain isolated, without caching stale state.
    past = [...past, JSON.parse(currentSnapshot)].slice(-limit);
    document = JSON.parse(nextSnapshot);
    future = [];
    return true;
  };

  const undo = () => {
    if (!past.length) return false;
    future = [cloneJson(document), ...future].slice(0, limit);
    document = past[past.length - 1];
    past = past.slice(0, -1);
    return true;
  };

  const redo = () => {
    if (!future.length) return false;
    past = [...past, cloneJson(document)].slice(-limit);
    document = future[0];
    future = future.slice(1);
    return true;
  };

  // Save acknowledgements are tied to the exact submitted snapshot. If the user
  // edits while a request is in flight, those newer edits remain dirty.
  const markSaved = (acknowledgedDocument = document) => {
    savedSnapshot = serialize(acknowledgedDocument);
    return serialize(document) === savedSnapshot;
  };

  const reset = (nextDocument) => {
    document = cloneJson(nextDocument);
    savedSnapshot = serialize(nextDocument);
    past = [];
    future = [];
  };

  return Object.freeze({ getState, setDocument, undo, redo, markSaved, reset });
}
