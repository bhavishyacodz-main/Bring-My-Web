import type { JsonValue, SiteDocument } from "./template-types";

export const ADVANCED_VIEWPORTS = ["desktop", "tablet", "mobile"] as const;
export type AdvancedViewport = (typeof ADVANCED_VIEWPORTS)[number];
type JsonObject = Record<string, JsonValue>;
type ResponsiveStyle = { width?: string | number; minHeight?: string | number; padding?: string | number; gap?: string | number; columns?: string | number; align?: string; justify?: string };

const forbidden = new Set(["__proto__", "prototype", "constructor"]);

function objectValue(value: JsonValue | undefined): JsonObject {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

function isRecord(value: JsonValue | undefined): value is JsonObject {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

export function ensureAdvancedEditorState(document: SiteDocument): SiteDocument {
  const metadata = { ...document.metadata };
  const existing = objectValue(metadata.advancedEditor);
  const elements = { ...objectValue(existing.elements) };
  for (const [index, section] of document.sections.entries()) {
    const previous = objectValue(elements[section.id]);
    const responsive = objectValue(previous.responsive);
    elements[section.id] = {
      ...previous,
      visible: previous.visible !== false,
      locked: previous.locked === true,
      order: typeof previous.order === "number" ? previous.order : index,
      responsive: {
        desktop: objectValue(responsive.desktop),
        tablet: objectValue(responsive.tablet),
        mobile: objectValue(responsive.mobile)
      }
    };
  }
  metadata.advancedEditor = {
    ...existing,
    schemaVersion: 1,
    elements
  };
  return { ...document, metadata };
}

function updateSectionState(document: SiteDocument, sectionId: string, update: (state: JsonObject) => JsonObject): SiteDocument {
  const next = ensureAdvancedEditorState(document);
  const advanced = objectValue(next.metadata.advancedEditor);
  const elements = { ...objectValue(advanced.elements) };
  if (!elements[sectionId]) throw new Error("The selected section no longer exists.");
  elements[sectionId] = update(objectValue(elements[sectionId]));
  return { ...next, metadata: { ...next.metadata, advancedEditor: { ...advanced, elements } } };
}

export function updateAdvancedSectionState(document: SiteDocument, sectionId: string, patch: { visible?: boolean; locked?: boolean }): SiteDocument {
  if (!patch || typeof patch !== "object" || Object.keys(patch).some((key) => !["visible", "locked"].includes(key))) {
    throw new TypeError("Unsupported advanced section state.");
  }
  for (const value of Object.values(patch)) if (typeof value !== "boolean") throw new TypeError("Section state values must be boolean.");
  return updateSectionState(document, sectionId, (state) => ({ ...state, ...patch }));
}

export function updateAdvancedSectionVisibility(document: SiteDocument, sectionId: string, visible: boolean): SiteDocument {
  if (typeof visible !== "boolean") throw new TypeError("Section visibility must be boolean.");
  const section = document.sections.find((item) => item.id === sectionId);
  if (!section) throw new Error("The selected section no longer exists.");
  const next = updateAdvancedSectionState(document, sectionId, { visible });
  return {
    ...next,
    sections: next.sections.map((item) => item.id === sectionId ? { ...item, enabled: visible } : item)
  };
}

export function updateResponsiveSectionStyle(document: SiteDocument, sectionId: string, viewport: AdvancedViewport, patch: ResponsiveStyle): SiteDocument {
  if (!ADVANCED_VIEWPORTS.includes(viewport)) throw new TypeError("Unsupported viewport.");
  if (!patch || typeof patch !== "object" || Array.isArray(patch) || !Object.keys(patch).length) throw new TypeError("A style patch is required.");
  const allowed = new Set(["width", "minHeight", "padding", "gap", "columns", "align", "justify"]);
  for (const [key, value] of Object.entries(patch)) {
    if (!allowed.has(key) || (typeof value !== "string" && (typeof value !== "number" || !Number.isFinite(value)))) throw new TypeError("Unsupported responsive style value.");
    if (typeof value === "string" && (value.length > 64 || /[<>;{}]|url\s*\(|expression\s*\(/i.test(value))) throw new TypeError("Unsafe style values are not allowed.");
    if (["padding", "gap", "minHeight"].includes(key) && typeof value === "number" && (value < 0 || value > 2000)) throw new RangeError("Responsive dimensions must be between 0 and 2000.");
    if (key === "columns" && value !== "" && (!Number.isInteger(Number(value)) || Number(value) < 1 || Number(value) > 4)) throw new RangeError("Grid columns must be between 1 and 4.");
    if (key === "align" && !["", "start", "center", "end", "stretch"].includes(String(value))) throw new TypeError("Unsupported alignment.");
    if (key === "justify" && !["", "start", "center", "end", "space-between", "space-around"].includes(String(value))) throw new TypeError("Unsupported justification.");
  }
  return updateSectionState(document, sectionId, (state) => {
    const responsive = objectValue(state.responsive);
    const current = objectValue(responsive[viewport]);
    return { ...state, responsive: { ...responsive, [viewport]: { ...current, ...patch } as JsonValue } };
  });
}

export function resolveResponsiveSectionStyle(document: SiteDocument, sectionId: string, viewport: AdvancedViewport): ResponsiveStyle {
  if (!ADVANCED_VIEWPORTS.includes(viewport)) throw new TypeError("Unsupported viewport.");
  const advanced = objectValue(document.metadata.advancedEditor);
  const elements = objectValue(advanced.elements);
  const state = objectValue(elements[sectionId]);
  const responsive = objectValue(state.responsive);
  const style = responsive[viewport];
  return isRecord(style) ? style as ResponsiveStyle : {};
}

export function updateElementLayout(document: SiteDocument, sectionId: string, elementPath: string, patch: { x?: number; y?: number; rotation?: number; width?: number; height?: number }, viewport: AdvancedViewport = "desktop"): SiteDocument {
  if (!ADVANCED_VIEWPORTS.includes(viewport)) throw new TypeError("Unsupported viewport.");
  const parts = elementPath.startsWith("props.") ? elementPath.slice(6).split(".") : [];
  if (!parts.length || parts.some((part) => !/^(?:[A-Za-z][A-Za-z0-9_]*|[0-9]+|@[A-Za-z0-9_-]{1,40})$/.test(part) || forbidden.has(part))) throw new TypeError("A valid template element path is required.");
  if (!patch || typeof patch !== "object" || !Object.keys(patch).length || Object.keys(patch).some((key) => !["x", "y", "rotation", "width", "height"].includes(key))) throw new TypeError("Unsupported element layout patch.");
  for (const [key, value] of Object.entries(patch)) {
    if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError("Element layout values must be finite numbers.");
    if ((key === "x" || key === "y") && Math.abs(value) > 2000) throw new RangeError("Element movement exceeds the allowed bounds.");
    if (key === "rotation" && (value < -180 || value > 180)) throw new RangeError("Rotation must be between -180 and 180 degrees.");
    if (key === "width" && value !== 0 && (value < 40 || value > 2000)) throw new RangeError("Element width is outside the allowed range.");
    if (key === "height" && value !== 0 && (value < 24 || value > 2000)) throw new RangeError("Element height is outside the allowed range.");
  }
  return updateSectionState(document, sectionId, (state) => {
    const key = viewport === "desktop" ? "elementLayouts" : "responsiveElementLayouts";
    const allLayouts = objectValue(state[key]);
    const viewportLayouts = viewport === "desktop" ? allLayouts : objectValue(allLayouts[viewport]);
    const current = objectValue(viewportLayouts[elementPath]);
    const nextViewport = { ...viewportLayouts, [elementPath]: { ...current, ...patch } };
    return { ...state, [key]: viewport === "desktop" ? nextViewport : { ...allLayouts, [viewport]: nextViewport } };
  });
}

export function isAdvancedSectionLocked(document: SiteDocument, sectionId: string): boolean {
  const advanced = objectValue(document.metadata.advancedEditor);
  const elements = objectValue(advanced.elements);
  const state = objectValue(elements[sectionId]);
  return state.locked === true;
}

export function resolveElementLayout(document: SiteDocument, sectionId: string, elementPath: string, viewport: AdvancedViewport): { x?: number; y?: number; rotation?: number; width?: number; height?: number } {
  if (!ADVANCED_VIEWPORTS.includes(viewport)) throw new TypeError("Unsupported viewport.");
  const advanced = objectValue(document.metadata.advancedEditor);
  const elements = objectValue(advanced.elements);
  const state = objectValue(elements[sectionId]);
  const allLayouts = viewport === "desktop" ? objectValue(state.elementLayouts) : objectValue(objectValue(state.responsiveElementLayouts)[viewport]);
  const layout = objectValue(allLayouts[elementPath]);
  const result: { x?: number; y?: number; rotation?: number; width?: number; height?: number } = {};
  for (const key of ["x", "y", "rotation", "width", "height"] as const) {
    const value = layout[key];
    if (typeof value === "number" && Number.isFinite(value)) result[key] = value;
  }
  return result;
}

export function getKeyboardLayoutPatch(
  key: string,
  current: { x?: number; y?: number; width?: number; height?: number },
  step = 1,
  resize = false
): { x?: number; y?: number; width?: number; height?: number } | null {
  if (!Number.isFinite(step) || step <= 0 || step > 64) throw new RangeError("Keyboard layout steps must be between 0 and 64.");
  const x = current.x ?? 0;
  const y = current.y ?? 0;
  const width = current.width ?? 40;
  const height = current.height ?? 24;
  if (resize) {
    if (key === "ArrowLeft") return { width: Math.max(40, Math.min(2000, width - step)) };
    if (key === "ArrowRight") return { width: Math.max(40, Math.min(2000, width + step)) };
    if (key === "ArrowUp") return { height: Math.max(24, Math.min(2000, height - step)) };
    if (key === "ArrowDown") return { height: Math.max(24, Math.min(2000, height + step)) };
  } else {
    if (key === "ArrowLeft") return { x: Math.max(-2000, Math.min(2000, x - step)) };
    if (key === "ArrowRight") return { x: Math.max(-2000, Math.min(2000, x + step)) };
    if (key === "ArrowUp") return { y: Math.max(-2000, Math.min(2000, y - step)) };
    if (key === "ArrowDown") return { y: Math.max(-2000, Math.min(2000, y + step)) };
  }
  return null;
}

export function getAdjacentElementPath(paths: readonly string[], currentPath: string, direction: "previous" | "next"): string | null {
  const unique = [...new Set(paths.filter((path) => typeof path === "string" && /^props\.[A-Za-z0-9_.@-]+$/.test(path)))];
  if (!unique.length) return null;
  const currentIndex = unique.indexOf(currentPath);
  if (currentIndex < 0) return direction === "next" ? unique[0] : unique[unique.length - 1];
  const nextIndex = currentIndex + (direction === "next" ? 1 : -1);
  return nextIndex >= 0 && nextIndex < unique.length ? unique[nextIndex] : null;
}

export function toggleExpandedLayerIds(expandedIds: readonly string[], sectionId: string): string[] {
  if (!sectionId || typeof sectionId !== "string") throw new TypeError("A section ID is required.");
  const unique = [...new Set(expandedIds.filter((id) => typeof id === "string" && id.length > 0))];
  return unique.includes(sectionId) ? unique.filter((id) => id !== sectionId) : [...unique, sectionId];
}

export function snapCanvasValue(value: number, grid = 8): number {
  if (!Number.isFinite(value) || !Number.isFinite(grid) || grid <= 0 || grid > 128) {
    throw new RangeError("Canvas snap values must be finite and the grid must be between 0 and 128.");
  }
  return Math.round(value / grid) * grid;
}

export type CanvasResizeEdges = { top: boolean; right: boolean; bottom: boolean; left: boolean };

export function getCanvasResizeEdges(
  rect: { left: number; top: number; right: number; bottom: number; width: number; height: number },
  clientX: number,
  clientY: number,
  handleSize = 16
): CanvasResizeEdges {
  if (![rect.left, rect.top, rect.right, rect.bottom, rect.width, rect.height, clientX, clientY, handleSize].every(Number.isFinite) ||
      rect.width <= 0 || rect.height <= 0 || handleSize <= 0 || handleSize > 64) {
    throw new RangeError("Canvas resize bounds and pointer coordinates must be finite and positive.");
  }
  const handle = Math.min(handleSize, rect.width / 4, rect.height / 4);
  return {
    top: clientY <= rect.top + handle,
    right: clientX >= rect.right - handle,
    bottom: clientY >= rect.bottom - handle,
    left: clientX <= rect.left + handle
  };
}
