"use client";

import type { SiteDocument } from "./template-types";
import { ADVANCED_VIEWPORTS, ensureAdvancedEditorState, resolveResponsiveSectionStyle, updateAdvancedSectionState, updateElementLayout, updateResponsiveSectionStyle, type AdvancedViewport } from "./advanced-editor-model";

interface CanvasElementOption { path: string; label: string; }

interface Props {
  canvasElements: CanvasElementOption[];
  onSelectElement: (path: string) => void;
  document: SiteDocument;
  sectionId: string;
  selectedPath: string;
  viewport: AdvancedViewport;
  onViewportChange: (viewport: AdvancedViewport) => void;
  onChange: (document: SiteDocument, message: string) => void;
  onNotice: (message: string) => void;
}

const dimensionFields = ["width", "minHeight", "padding", "gap"] as const;
const elementFields = ["x", "y", "rotation", "width", "height"] as const;

export default function AdvancedEditorControls({ document, sectionId, selectedPath, viewport, canvasElements, onSelectElement, onViewportChange, onChange, onNotice }: Props) {
  const current = document.sections.find((section) => section.id === sectionId);
  const stateDocument = ensureAdvancedEditorState(document);
  const advanced = stateDocument.metadata.advancedEditor;
  const elements = advanced && typeof advanced === "object" && !Array.isArray(advanced) && "elements" in advanced ? advanced.elements : undefined;
  const sectionState = elements && typeof elements === "object" && !Array.isArray(elements) ? elements[sectionId] : undefined;
  const state = sectionState && typeof sectionState === "object" && !Array.isArray(sectionState) ? sectionState : {};
  const style = resolveResponsiveSectionStyle(stateDocument, sectionId, viewport);

  const updateElement = (key: (typeof elementFields)[number], value: number) => {
    try {
      onChange(updateElementLayout(document, sectionId, selectedPath, { [key]: value }, viewport), "Advanced element layout updated locally");
    } catch (error) {
      onNotice(error instanceof Error ? error.message : "That element layout value is not supported.");
    }
  };

  const updateStyle = (key: string, value: string | number) => {
    try {
      onChange(updateResponsiveSectionStyle(document, sectionId, viewport, { [key]: value }), "Advanced responsive layout updated locally");
    } catch (error) {
      onNotice(error instanceof Error ? error.message : "That layout value is not supported.");
    }
  };

  if (!current) return <p>Select a section to edit its advanced layout.</p>;

  const advancedState = state as Record<string, unknown>;
  const allLayouts = viewport === "desktop"
    ? advancedState.elementLayouts as Record<string, Record<string, number>> | undefined
    : (advancedState.responsiveElementLayouts as Record<string, Record<string, Record<string, number>>> | undefined)?.[viewport];
  const selectedLayout = allLayouts?.[selectedPath] ?? {};

  return <section className="bmw-advanced-controls">
    <div className="bmw-advanced-section-state">
      <label><input type="checkbox" checked={state.visible !== false} onChange={(event) => onChange(updateAdvancedSectionState(document, sectionId, { visible: event.target.checked }), "Advanced section visibility updated locally")} /> Visible in advanced layout</label>
      <label><input type="checkbox" checked={state.locked === true} onChange={(event) => onChange(updateAdvancedSectionState(document, sectionId, { locked: event.target.checked }), event.target.checked ? "Section locked" : "Section unlocked")} /> Lock section content</label>
    </div>
    <p className="bmw-editor-help">Select a text or content element directly on the canvas to inspect its template field. Layout settings below apply to the selected section.</p>
    <p className="bmw-editor-selected-path" aria-live="polite">{selectedPath ? "Selected element: " + selectedPath : "No individual element selected"}</p>
    <section className="bmw-advanced-element-list" aria-label="Editable canvas elements">
      <h3>Elements</h3>
      {canvasElements.length ? <ul>{canvasElements.map((element) => <li key={element.path}>
        <button type="button" className={selectedPath === element.path ? "active" : ""} aria-pressed={selectedPath === element.path} onClick={() => onSelectElement(element.path)}>
          <span>{element.label}</span><small>{element.path}</small>
        </button>
      </li>)}</ul> : <p className="bmw-editor-help">No visible editable elements are registered in this section.</p>}
    </section>
    {selectedPath ? <>
      <h3>Element layout</h3>
      {elementFields.map((key) => <label className="bmw-editor-field" key={key}>
        <span>{key === "x" ? "Horizontal position" : key === "y" ? "Vertical position" : key[0].toUpperCase() + key.slice(1)}</span>
        <input type="number" value={selectedLayout[key] ?? 0} onChange={(event) => updateElement(key, Number(event.target.value))} />
      </label>)}
    </> : null}
    <h3>Responsive layout</h3>
    <div className="bmw-advanced-viewport-tabs">{ADVANCED_VIEWPORTS.map((item) => <button key={item} type="button" className={viewport === item ? "active" : ""} aria-pressed={viewport === item} onClick={() => onViewportChange(item)}>{item[0].toUpperCase() + item.slice(1)}</button>)}</div>
    {dimensionFields.map((key) => <label className="bmw-editor-field" key={key}>
      <span>{key === "minHeight" ? "Minimum height" : key[0].toUpperCase() + key.slice(1)}</span>
      <input type="text" value={style[key] === undefined ? "" : String(style[key])} placeholder={key === "width" ? "100%" : "Default"} onChange={(event) => updateStyle(key, event.target.value)} />
    </label>)}
    <label className="bmw-editor-field"><span>Grid columns</span><select value={style.columns === undefined ? "" : String(style.columns)} onChange={(event) => updateStyle("columns", event.target.value === "" ? "" : Number(event.target.value))}><option value="">Template default</option>{[1, 2, 3, 4].map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
    <label className="bmw-editor-field"><span>Alignment</span><select value={style.align ?? ""} onChange={(event) => updateStyle("align", event.target.value)}><option value="">Template default</option><option value="start">Start</option><option value="center">Center</option><option value="end">End</option><option value="stretch">Stretch</option></select></label>
    <label className="bmw-editor-field"><span>Justification</span><select value={style.justify ?? ""} onChange={(event) => updateStyle("justify", event.target.value)}><option value="">Template default</option><option value="start">Start</option><option value="center">Center</option><option value="end">End</option><option value="space-between">Space between</option><option value="space-around">Space around</option></select></label>
  </section>;
}
