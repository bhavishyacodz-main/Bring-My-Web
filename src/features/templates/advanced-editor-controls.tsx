"use client";

import { useState } from "react";
import type { SiteDocument } from "./template-types";
import { ADVANCED_VIEWPORTS, ensureAdvancedEditorState, resolveResponsiveSectionStyle, updateAdvancedSectionState, updateAdvancedSectionVisibility, updateElementLayout, updateResponsiveSectionStyle, toggleExpandedLayerIds, type AdvancedViewport } from "./advanced-editor-model";

interface CanvasElementOption { sectionId: string; path: string; label: string; }

interface Props {
  canvasElements: CanvasElementOption[];
  requiredSectionIds: string[];
  onSelectSection: (sectionId: string) => void;
  onSelectElement: (path: string, sectionId: string) => void;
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

function sectionStateFor(document: SiteDocument, sectionId: string): Record<string, unknown> {
  const advanced = ensureAdvancedEditorState(document).metadata.advancedEditor;
  if (!advanced || typeof advanced !== "object" || Array.isArray(advanced) || !("elements" in advanced)) return {};
  const elements = advanced.elements;
  if (!elements || typeof elements !== "object" || Array.isArray(elements)) return {};
  const state = elements[sectionId];
  return state && typeof state === "object" && !Array.isArray(state) ? state as Record<string, unknown> : {};
}

function sectionLabel(type: string): string {
  return type.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]/g, " ").replace(/^./, (letter) => letter.toUpperCase());
}

export default function AdvancedEditorControls({ document, sectionId, selectedPath, viewport, canvasElements, requiredSectionIds, onSelectSection, onSelectElement, onViewportChange, onChange, onNotice }: Props) {
  const current = document.sections.find((section) => section.id === sectionId);
  const stateDocument = ensureAdvancedEditorState(document);
  const selectedState = sectionStateFor(stateDocument, sectionId);
  const style = resolveResponsiveSectionStyle(stateDocument, sectionId, viewport);
  const [expandedSections, setExpandedSections] = useState<string[]>([sectionId]);

  const updateElement = (key: (typeof elementFields)[number], value: number) => {
    if (selectedState.locked === true) {
      onNotice("Unlock this section before changing its element layout.");
      return;
    }
    try {
      onChange(updateElementLayout(document, sectionId, selectedPath, { [key]: value }, viewport), "Advanced element layout updated locally");
    } catch (error) {
      onNotice(error instanceof Error ? error.message : "That element layout value is not supported.");
    }
  };

  const updateStyle = (key: string, value: string | number) => {
    if (selectedState.locked === true) {
      onNotice("Unlock this section before changing its layout.");
      return;
    }
    try {
      onChange(updateResponsiveSectionStyle(document, sectionId, viewport, { [key]: value }), "Advanced responsive layout updated locally");
    } catch (error) {
      onNotice(error instanceof Error ? error.message : "That layout value is not supported.");
    }
  };

  const toggleExpanded = (id: string) => setExpandedSections((items) => toggleExpandedLayerIds(items, id));
  const selectSection = (id: string) => {
    setExpandedSections((items) => items.includes(id) ? items : [...items, id]);
    onSelectSection(id);
  };

  if (!current) return <p>Select a section to edit its advanced layout.</p>;

  const allLayouts = viewport === "desktop"
    ? (selectedState.elementLayouts as Record<string, Record<string, number>> | undefined)
    : (selectedState.responsiveElementLayouts as Record<string, Record<string, Record<string, number>>> | undefined)?.[viewport];
  const selectedLayout = allLayouts?.[selectedPath] ?? {};
  const selectedLocked = selectedState.locked === true;

  return <section className="bmw-advanced-controls">
    <nav className="bmw-advanced-layer-tree" aria-label="Page layers">
      <div className="bmw-advanced-layer-tree-heading"><h3>Page structure</h3><span>{document.sections.length} sections</span></div>
      <ol>
        {document.sections.map((section, index) => {
          const state = sectionStateFor(stateDocument, section.id);
          const expanded = expandedSections.includes(section.id);
          const selected = section.id === sectionId;
          const locked = state.locked === true;
          const required = requiredSectionIds.includes(section.id);
          const visible = section.enabled !== false && state.visible !== false;
          const sectionElements = canvasElements.filter((element) => element.sectionId === section.id);
          return <li className="bmw-advanced-layer-section" key={section.id} data-section-id={section.id}>
            <div className={"bmw-advanced-layer-row" + (selected ? " selected" : "")}>
              <button type="button" className="bmw-advanced-layer-disclosure" aria-label={(expanded ? "Collapse " : "Expand ") + sectionLabel(section.type)} aria-expanded={expanded} aria-controls={"bmw-layer-elements-" + section.id} onClick={() => toggleExpanded(section.id)} onKeyDown={(event) => {
                if (event.key === " " || event.code === "Space" || event.key === "Enter") {
                  event.preventDefault();
                  toggleExpanded(section.id);
                }
              }}>{expanded ? "▾" : "▸"}</button>
              <button type="button" className="bmw-advanced-layer-select" aria-current={selected ? "true" : undefined} onClick={() => selectSection(section.id)}>
                <span className="bmw-advanced-layer-index">{String(index + 1).padStart(2, "0")}</span>
                <span>{sectionLabel(section.type)}</span>
                {selected ? <span className="bmw-advanced-layer-selected" aria-label="Selected section">Selected</span> : null}
              </button>
              <label className="bmw-advanced-layer-toggle" title={visible ? "Hide section" : "Show section"}>
                <input type="checkbox" aria-label={(visible ? "Hide " : "Show ") + sectionLabel(section.type)} checked={visible} disabled={required} onChange={(event) => onChange(updateAdvancedSectionVisibility(document, section.id, event.target.checked), event.target.checked ? "Section shown" : "Section hidden")} />
                <span aria-hidden="true">{visible ? "Visible" : "Hidden"}</span>
              </label>
              <label className="bmw-advanced-layer-toggle" title={locked ? "Unlock section" : "Lock section"}>
                <input type="checkbox" aria-label={(locked ? "Unlock " : "Lock ") + sectionLabel(section.type)} checked={locked} onKeyDown={(event) => { if (event.key === " " || event.code === "Space") { event.preventDefault(); event.currentTarget.click(); } }} onChange={(event) => onChange(updateAdvancedSectionState(document, section.id, { locked: event.target.checked }), event.target.checked ? "Section locked" : "Section unlocked")} />
                <span aria-hidden="true">{locked ? "Locked" : "Unlocked"}</span>
              </label>
            </div>
            {expanded ? <ol id={"bmw-layer-elements-" + section.id} className="bmw-advanced-layer-elements" aria-label={"Elements in " + sectionLabel(section.type)}>
              {sectionElements.map((element) => {
                const elementSelected = selected && selectedPath === element.path;
                return <li key={element.path}>
                  <button type="button" className={"bmw-advanced-layer-element" + (elementSelected ? " selected" : "")} aria-pressed={elementSelected} disabled={locked} onClick={() => onSelectElement(element.path, section.id)}>
                    <span className="bmw-advanced-layer-element-marker" aria-hidden="true">{elementSelected ? "●" : "○"}</span>
                    <span className="bmw-advanced-layer-element-copy"><span>{element.label}</span><small>{element.path}</small></span>
                    {elementSelected ? <span className="bmw-advanced-layer-selected">Selected</span> : null}
                  </button>
                </li>;
              })}
              {!sectionElements.length ? <li className="bmw-advanced-layer-empty">{visible ? "No visible editable elements" : "Show this section to inspect its elements"}</li> : null}
            </ol> : null}
          </li>;
        })}
      </ol>
    </nav>
    <p className="bmw-editor-help">Select a section or an editable element. Locked sections cannot be changed until unlocked. Required sections cannot be hidden.</p>
    <p className="bmw-editor-selected-path" aria-live="polite">{selectedPath ? "Selected element: " + selectedPath : "Selected section: " + sectionLabel(current.type)}</p>
    {selectedPath ? <>
      <h3>Element layout</h3>
      {elementFields.map((key) => <label className="bmw-editor-field" key={key}>
        <span>{key === "x" ? "Horizontal position" : key === "y" ? "Vertical position" : key[0].toUpperCase() + key.slice(1)}</span>
        <input type="number" disabled={selectedLocked} value={selectedLayout[key] ?? 0} onChange={(event) => updateElement(key, Number(event.target.value))} />
      </label>)}
    </> : null}
    <h3>Responsive layout</h3>
    <div className="bmw-advanced-viewport-tabs">{ADVANCED_VIEWPORTS.map((item) => <button key={item} type="button" className={viewport === item ? "active" : ""} aria-pressed={viewport === item} onClick={() => onViewportChange(item)}>{item[0].toUpperCase() + item.slice(1)}</button>)}</div>
    {dimensionFields.map((key) => <label className="bmw-editor-field" key={key}>
      <span>{key === "minHeight" ? "Minimum height" : key[0].toUpperCase() + key.slice(1)}</span>
      <input type="text" disabled={selectedLocked} value={style[key] === undefined ? "" : String(style[key])} placeholder={key === "width" ? "100%" : "Default"} onChange={(event) => updateStyle(key, event.target.value)} />
    </label>)}
    <label className="bmw-editor-field"><span>Grid columns</span><select disabled={selectedLocked} value={style.columns === undefined ? "" : String(style.columns)} onChange={(event) => updateStyle("columns", event.target.value === "" ? "" : Number(event.target.value))}><option value="">Template default</option>{[1, 2, 3, 4].map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
    <label className="bmw-editor-field"><span>Alignment</span><select disabled={selectedLocked} value={style.align ?? ""} onChange={(event) => updateStyle("align", event.target.value)}><option value="">Template default</option><option value="start">Start</option><option value="center">Center</option><option value="end">End</option><option value="stretch">Stretch</option></select></label>
    <label className="bmw-editor-field"><span>Justification</span><select disabled={selectedLocked} value={style.justify ?? ""} onChange={(event) => updateStyle("justify", event.target.value)}><option value="">Template default</option><option value="start">Start</option><option value="center">Center</option><option value="end">End</option><option value="space-between">Space between</option><option value="space-around">Space around</option></select></label>
  </section>;
}
