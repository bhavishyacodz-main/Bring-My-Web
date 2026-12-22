import { describe, expect, it } from "vitest";
import { createSimpleEditorHistory } from "@/site-studio/editor/simple-editor-history.js";

const initial = { site: { title: "Original" }, sections: [{ id: "hero", enabled: true }] };

describe("simple editor document history", () => {
  it("supports isolated undo and redo snapshots", () => {
    const history = createSimpleEditorHistory(initial);
    history.setDocument((current) => ({ ...current, site: { ...current.site, title: "First edit" } }));
    history.setDocument((current) => ({ ...current, sections: [{ ...current.sections[0], enabled: false }] }));
    expect(history.getState()).toMatchObject({ canUndo: true, canRedo: false, isDirty: true });
    expect(history.undo()).toBe(true);
    expect(history.getState().document.sections[0].enabled).toBe(true);
    expect(history.getState().document.site.title).toBe("First edit");
    expect(history.redo()).toBe(true);
    expect(history.getState().document.sections[0].enabled).toBe(false);
  });


  it("isolates the live document when an updater mutates its input", () => {
    const history = createSimpleEditorHistory(initial);
    history.setDocument((current) => {
      current.site.title = "Mutated safely";
      return current;
    });
    expect(history.getState().document.site.title).toBe("Mutated safely");
    expect(history.undo()).toBe(true);
    expect(history.getState().document.site.title).toBe("Original");
  });

  it("keeps edits made during an in-flight save dirty after the acknowledged snapshot", () => {
    const history = createSimpleEditorHistory(initial);
    const submitted = { ...initial, site: { ...initial.site, title: "Submitted title" } };
    history.setDocument(submitted);
    history.markSaved(submitted);
    history.setDocument((current) => ({ ...current, site: { ...current.site, title: "Newer edit" } }));
    expect(history.getState().isDirty).toBe(true);
    expect(history.getState().document.site.title).toBe("Newer edit");
  });

  it("clears redo history after a new edit and bounds history size", () => {
    const history = createSimpleEditorHistory(initial, { limit: 2 });
    history.setDocument({ ...initial, site: { title: "One" } });
    history.setDocument({ ...initial, site: { title: "Two" } });
    history.setDocument({ ...initial, site: { title: "Three" } });
    expect(history.getState().undoCount).toBe(2);
    history.undo();
    history.setDocument({ ...initial, site: { title: "Replacement" } });
    expect(history.getState().canRedo).toBe(false);
  });
});
