import { describe, expect, it } from "vitest";
import { getTemplatePackage } from "@/features/templates/template-registry";
import { ensureAdvancedEditorState, getAdjacentElementPath, getCanvasResizeEdges, getKeyboardLayoutPatch, isAdvancedSectionLocked, resolveElementLayout, resolveResponsiveSectionStyle, snapCanvasValue, toggleExpandedLayerIds, updateAdvancedSectionState, updateAdvancedSectionVisibility, updateElementLayout, updateResponsiveSectionStyle } from "@/features/templates/advanced-editor-model";
import { cloneTemplateDefaultDocument } from "@/features/templates/validate-template-document";

describe("advanced editor document model", () => {
  const createDocument = () => {
    const template = getTemplatePackage("bio-studio")!;
    return cloneTemplateDefaultDocument(template);
  };

  it("initializes section state without changing template content", () => {
    const document = createDocument();
    const next = ensureAdvancedEditorState(document);
    expect(next.metadata.advancedEditor).toBeDefined();
    expect(next.sections).toEqual(document.sections);
    expect(next.metadata).not.toBe(document.metadata);
  });

  it("keeps layer visibility and the shared enabled flag in sync", () => {
    const document = createDocument();
    const sectionId = document.sections[0].id;
    const initiallyHidden = { ...document, sections: document.sections.map((section, index) => index === 0 ? { ...section, enabled: false } : section) };
    const shown = updateAdvancedSectionVisibility(initiallyHidden, sectionId, true);
    expect(shown.sections[0].enabled).toBe(true);
    expect((shown.metadata.advancedEditor as Record<string, unknown>).elements).toMatchObject({ [sectionId]: { visible: true } });
    const hidden = updateAdvancedSectionVisibility(shown, sectionId, false);
    expect(hidden.sections[0].enabled).toBe(false);
    expect((hidden.metadata.advancedEditor as Record<string, unknown>).elements).toMatchObject({ [sectionId]: { visible: false } });
    expect(initiallyHidden.sections[0].enabled).toBe(false);
    expect(() => updateAdvancedSectionVisibility(document, "missing", true)).toThrow();
  });

  it("stores independent responsive section styles by viewport", () => {
    const document = createDocument();
    const sectionId = document.sections[0].id;
    const next = updateResponsiveSectionStyle(document, sectionId, "mobile", { padding: 24, columns: 1, align: "center" });
    expect(resolveResponsiveSectionStyle(next, sectionId, "mobile")).toEqual({ padding: 24, columns: 1, align: "center" });
    expect(resolveResponsiveSectionStyle(next, sectionId, "desktop")).toEqual({});
    expect(document.metadata.advancedEditor).toBeUndefined();
  });

  it("rejects unsafe and out-of-range responsive style values", () => {
    const document = createDocument();
    const sectionId = document.sections[0].id;
    expect(() => updateResponsiveSectionStyle(document, sectionId, "mobile", { width: "url(https://example.test)" })).toThrow();
    expect(() => updateResponsiveSectionStyle(document, sectionId, "tablet", { columns: 9 })).toThrow();
    expect(() => updateResponsiveSectionStyle(document, sectionId, "desktop", { padding: -1 })).toThrow();
  });

  it("stores bounded element layout per viewport", () => {
    const document = createDocument();
    const sectionId = document.sections[0].id;
    const next = updateElementLayout(document, sectionId, "props.title", { x: 24, y: 18, width: 480 }, "mobile");
    const state = (next.metadata.advancedEditor as Record<string, unknown>).elements as Record<string, Record<string, unknown>>;
    const responsive = state[sectionId].responsiveElementLayouts as Record<string, Record<string, unknown>>;
    expect(responsive.mobile?.["props.title"]).toEqual({ x: 24, y: 18, width: 480 });
    expect(resolveElementLayout(next, sectionId, "props.title", "mobile")).toEqual({ x: 24, y: 18, width: 480 });
    expect(resolveElementLayout(next, sectionId, "props.title", "desktop")).toEqual({});
    expect(() => updateElementLayout(document, sectionId, "props.title", { width: 12 })).toThrow();
    expect(() => updateElementLayout(document, sectionId, "props.__proto__.x", { x: 0 })).toThrow();
    expect(() => updateElementLayout(document, sectionId, "props.title", { x: 0 }, "wide" as "desktop")).toThrow();
    expect(() => updateElementLayout(document, sectionId, "props.title", {})).toThrow();
  });

  it("detects all eight resize handles and leaves the center for dragging", () => {
    const rect = { left: 100, top: 100, right: 300, bottom: 200, width: 200, height: 100 };
    expect(getCanvasResizeEdges(rect, 101, 101)).toEqual({ top: true, right: false, bottom: false, left: true });
    expect(getCanvasResizeEdges(rect, 200, 101)).toEqual({ top: true, right: false, bottom: false, left: false });
    expect(getCanvasResizeEdges(rect, 299, 101)).toEqual({ top: true, right: true, bottom: false, left: false });
    expect(getCanvasResizeEdges(rect, 101, 150)).toEqual({ top: false, right: false, bottom: false, left: true });
    expect(getCanvasResizeEdges(rect, 299, 150)).toEqual({ top: false, right: true, bottom: false, left: false });
    expect(getCanvasResizeEdges(rect, 101, 199)).toEqual({ top: false, right: false, bottom: true, left: true });
    expect(getCanvasResizeEdges(rect, 200, 199)).toEqual({ top: false, right: false, bottom: true, left: false });
    expect(getCanvasResizeEdges(rect, 299, 199)).toEqual({ top: false, right: true, bottom: true, left: false });
    expect(getCanvasResizeEdges(rect, 200, 150)).toEqual({ top: false, right: false, bottom: false, left: false });
    expect(() => getCanvasResizeEdges(rect, 200, 150, 0)).toThrow();
  });

  it("supports accessible keyboard movement and resizing with bounded steps", () => {
    expect(getKeyboardLayoutPatch("ArrowRight", { x: 10, y: 20 }, 1)).toEqual({ x: 11 });
    expect(getKeyboardLayoutPatch("ArrowUp", { x: 10, y: 20 }, 8)).toEqual({ y: 12 });
    expect(getKeyboardLayoutPatch("ArrowLeft", { width: 120 }, 8, true)).toEqual({ width: 112 });
    expect(getKeyboardLayoutPatch("ArrowDown", { height: 80 }, 1, true)).toEqual({ height: 81 });
    expect(getKeyboardLayoutPatch("Enter", {}, 1)).toBeNull();
    expect(getKeyboardLayoutPatch("ArrowLeft", { x: -2000 }, 8)).toEqual({ x: -2000 });
    expect(getKeyboardLayoutPatch("ArrowUp", { height: 24 }, 8, true)).toEqual({ height: 24 });
    expect(() => getKeyboardLayoutPatch("ArrowRight", {}, 65)).toThrow();
  });

  it("navigates editable canvas fields in document order without wrapping", () => {
    const paths = ["props.headline", "props.subtitle", "props.actions.@primary.label", "props.headline", "invalid"];
    expect(getAdjacentElementPath(paths, "props.headline", "next")).toBe("props.subtitle");
    expect(getAdjacentElementPath(paths, "props.subtitle", "next")).toBe("props.actions.@primary.label");
    expect(getAdjacentElementPath(paths, "props.actions.@primary.label", "next")).toBeNull();
    expect(getAdjacentElementPath(paths, "props.subtitle", "previous")).toBe("props.headline");
    expect(getAdjacentElementPath(paths, "missing", "next")).toBe("props.headline");
    expect(getAdjacentElementPath(paths, "missing", "previous")).toBe("props.actions.@primary.label");
    expect(getAdjacentElementPath([], "", "next")).toBeNull();
  });

  it("toggles expanded layer IDs immutably without duplicates", () => {
    const original = ["hero", "about", "hero"];
    expect(toggleExpandedLayerIds(original, "hero")).toEqual(["about"]);
    expect(toggleExpandedLayerIds(original, "contact")).toEqual(["hero", "about", "contact"]);
    expect(original).toEqual(["hero", "about", "hero"]);
    expect(() => toggleExpandedLayerIds(original, "")).toThrow();
  });

  it("snaps canvas values to a bounded grid", () => {
    expect(snapCanvasValue(13)).toBe(16);
    expect(snapCanvasValue(-13)).toBe(-16);
    expect(snapCanvasValue(22, 10)).toBe(20);
    expect(() => snapCanvasValue(Number.NaN)).toThrow();
    expect(() => snapCanvasValue(10, 0)).toThrow();
  });

  it("tracks advanced section visibility and lock state", () => {
    const document = createDocument();
    const sectionId = document.sections[0].id;
    const next = updateAdvancedSectionState(document, sectionId, { visible: false, locked: true });
    const state = (next.metadata.advancedEditor as Record<string, unknown>).elements as Record<string, Record<string, unknown>>;
    expect(state[sectionId]).toMatchObject({ visible: false, locked: true });
    expect(isAdvancedSectionLocked(next, sectionId)).toBe(true);
    expect(isAdvancedSectionLocked(document, sectionId)).toBe(false);
  });
});
