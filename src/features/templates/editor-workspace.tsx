"use client";

import { useMemo, useState } from "react";
import type { MouseEvent } from "react";
import TemplatePreviewRenderer from "./template-renderers";
import { getTemplatePackage } from "./template-registry";
import type { JsonValue, SiteDocument } from "./template-types";
import { validateTemplateDocument } from "./validate-template-document";

type Mode = "easy" | "simple" | "advanced" | "professional";
type Viewport = "desktop" | "tablet" | "mobile";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function writePath<T>(value: T, path: string, nextValue: JsonValue): T {
  const parts = path.split(".");
  if (!parts.length || parts.some((part) => !part || ["__proto__", "prototype", "constructor"].includes(part))) {
    throw new Error("This editor field path is not allowed.");
  }
  const update = (current: unknown, index: number): unknown => {
    const key = parts[index];
    if (Array.isArray(current)) {
      if (key.startsWith("@")) return current.map((item) => item && typeof item === "object" && "id" in item && (item as { id?: unknown }).id === key.slice(1) ? update(item, index + 1) : item);
      if (!/^(0|[1-9][0-9]*)$/.test(key)) return current;
      const next = current.slice();
      const arrayIndex = Number(key);
      next[arrayIndex] = index === parts.length - 1 ? nextValue : update(next[arrayIndex], index + 1);
      return next;
    }
    const source = current && typeof current === "object" ? current as Record<string, unknown> : {};
    if (index === parts.length - 1) return { ...source, [key]: nextValue };
    return { ...source, [key]: update(source[key], index + 1) };
  };
  return update(value, 0) as T;
}

function labelFor(value: string): string {
  return value.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]/g, " ").replace(/^./, (letter) => letter.toUpperCase());
}

function isEditablePrimitive(value: unknown): value is string | number | boolean {
  return typeof value === "string" || typeof value === "number" || typeof value === "boolean";
}

export interface TemplateEditorWorkspaceProps {
  templateId: string;
  initialDocument: SiteDocument;
}

export default function TemplateEditorWorkspace({ templateId, initialDocument }: TemplateEditorWorkspaceProps) {
  const template = getTemplatePackage(templateId);
  const [document, setDocument] = useState(() => clone(initialDocument));
  const [history, setHistory] = useState<SiteDocument[]>([]);
  const [future, setFuture] = useState<SiteDocument[]>([]);
  const [mode, setMode] = useState<Mode>("simple");
  const [viewport, setViewport] = useState<Viewport>("desktop");
  const [selectedSectionId, setSelectedSectionId] = useState(initialDocument.sections[0]?.id ?? "");
  const [selectedPath, setSelectedPath] = useState("");
  const [showSections, setShowSections] = useState(true);
  const [notice, setNotice] = useState("Changes are local to this preview. Draft saving is not connected yet.");

  const validation = useMemo(() => template ? validateTemplateDocument(document, template) : { valid: false, issues: [{ path: "$", message: "Template not found" }] }, [document, template]);
  const selectedSection = document.sections.find((section) => section.id === selectedSectionId) ?? document.sections[0];
  const selectedDefinition = template?.schema.sections.find((section) => section.type === selectedSection?.type);
  const fields = Object.entries(selectedDefinition?.propsSchema.properties ?? {}).filter(([key, schema]) => {
    const value = selectedSection?.props[key];
    return schema.type && ["string", "number", "integer", "boolean"].includes(schema.type) && isEditablePrimitive(value);
  });
  const viewportWidth = viewport === "mobile" ? "390px" : viewport === "tablet" ? "820px" : "100%";

  if (!template) return <main className="editor-error"><h1>Template unavailable</h1><p>This template is not registered in the trusted package registry.</p></main>;

  const commit = (next: SiteDocument, message: string) => {
    const result = validateTemplateDocument(next, template);
    if (!result.valid) {
      setNotice("That change was not applied because it would make the template document invalid.");
      return;
    }
    setHistory((items) => [...items.slice(-49), clone(document)]);
    setFuture([]);
    setDocument(next);
    setNotice(message);
  };

  const updateField = (path: string, value: JsonValue) => {
    if (!selectedSection) return;
    const sectionPath = "sections." + document.sections.findIndex((section) => section.id === selectedSection.id) + "." + path;
    commit(writePath(document, sectionPath, value), "Unsaved local change");
  };

  const moveSection = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= document.sections.length) return;
    const sections = document.sections.slice();
    [sections[index], sections[target]] = [sections[target], sections[index]];
    commit({ ...document, sections }, "Section order changed locally");
  };

  const toggleSection = (index: number) => {
    const sections = document.sections.map((section, position) => position === index ? { ...section, enabled: !section.enabled } : section);
    commit({ ...document, sections }, "Section visibility changed locally");
  };

  const removeSection = (index: number) => {
    const section = document.sections[index];
    if (!section) return;
    const definition = template.schema.sections.find((item) => item.type === section.type);
    if (definition?.required) {
      setNotice("This required section is part of the template and cannot be removed.");
      return;
    }
    const sections = document.sections.filter((item) => item.id !== section.id);
    commit({ ...document, sections }, "Optional section removed locally");
    if (selectedSectionId === section.id) setSelectedSectionId(sections[0]?.id ?? "");
  };

  const addSection = (type: string) => {
    const definition = template.schema.sections.find((section) => section.type === type);
    if (!definition || definition.required || (definition.singleton && document.sections.some((section) => section.type === type))) return;
    const section = { id: "section_" + type + "_" + (document.sections.length + 1), type, enabled: true, props: clone(definition.defaultProps ?? {}) };
    const next = { ...document, sections: [...document.sections, section] };
    if (!validateTemplateDocument(next, template).valid) {
      setNotice("This section cannot be added until its required content is configured.");
      return;
    }
    commit(next, "Section added locally");
    setSelectedSectionId(section.id);
  };

  const undo = () => {
    const previous = history.at(-1);
    if (!previous) return;
    setFuture((items) => [clone(document), ...items].slice(0, 50));
    setHistory((items) => items.slice(0, -1));
    setDocument(previous);
    setNotice("Last local change undone");
  };

  const redo = () => {
    const next = future[0];
    if (!next) return;
    setHistory((items) => [...items.slice(-49), clone(document)]);
    setFuture((items) => items.slice(1));
    setDocument(next);
    setNotice("Local change restored");
  };

  const selectFromCanvas = (event: MouseEvent<HTMLDivElement>) => {
    const target = (event.target as HTMLElement).closest<HTMLElement>("[data-av-path], [data-section-id]");
    if (!target) return;
    const sectionNode = target.closest<HTMLElement>("[data-section-id]");
    const sectionId = sectionNode?.dataset.sectionId;
    if (sectionId) setSelectedSectionId(sectionId);
    const path = target.dataset.avPath;
    if (path) setSelectedPath(path);
  };

  return (
    <main className="bmw-editor">
      <header className="bmw-editor-topbar">
        <div className="bmw-editor-brand"><span>BRINGMYWEB</span><strong>{template.manifest.name}</strong></div>
        <div className="bmw-editor-actions">
          <span className={validation.valid ? "bmw-editor-valid" : "bmw-editor-invalid"}>{validation.valid ? "Document valid" : "Needs attention"}</span>
          <button type="button" onClick={undo} disabled={!history.length}>Undo</button>
          <button type="button" onClick={redo} disabled={!future.length}>Redo</button>
          <button type="button" className="bmw-editor-exit" onClick={() => setNotice("This preview has no saved draft to exit to.")}>Preview only</button>
        </div>
      </header>
      <nav className="bmw-editor-modebar" aria-label="Editing mode">
        {(["easy", "simple", "advanced", "professional"] as const).map((item) => {
          const readiness = template.manifest.modeReadiness[item];
          const available = readiness === "schema-backed";
          return <button key={item} type="button" className={mode === item ? "active" : ""} disabled={!available} onClick={() => setMode(item)}>
            {labelFor(item)}{!available ? <small>{readiness === "planned" ? "In development" : "Limited"}</small> : null}
          </button>;
        })}
      </nav>
      <div className="bmw-editor-notice" role="status">{notice}</div>
      <div className="bmw-editor-layout">
        <aside className="bmw-editor-sidebar">
          <div className="bmw-editor-sidebar-heading"><h2>Sections</h2><button type="button" onClick={() => setShowSections((value) => !value)}>{showSections ? "Hide" : "Show"}</button></div>
          {showSections ? <ol className="bmw-editor-section-list">
            {document.sections.map((section, index) => <li key={section.id}>
              <button type="button" className={selectedSection?.id === section.id ? "selected" : ""} onClick={() => { setSelectedSectionId(section.id); setSelectedPath(""); }}>
                <span>{labelFor(section.type)}</span><small>{section.enabled ? "Visible" : "Hidden"}</small>
              </button>
              <div className="bmw-editor-section-actions">
                <button type="button" aria-label={`Move ${section.type} up`} disabled={index === 0} onClick={() => moveSection(index, -1)}>↑</button>
                <button type="button" aria-label={`Move ${section.type} down`} disabled={index === document.sections.length - 1} onClick={() => moveSection(index, 1)}>↓</button>
                <button type="button" onClick={() => toggleSection(index)}>{section.enabled ? "Hide" : "Show"}</button>
                <button type="button" onClick={() => removeSection(index)} disabled={Boolean(template.schema.sections.find((item) => item.type === section.type)?.required)}>Remove</button>
              </div>
            </li>)}
          </ol> : null}
          <label className="bmw-editor-add-label" htmlFor="bmw-add-section">Add optional section</label>
          <select id="bmw-add-section" defaultValue="" onChange={(event) => { if (event.target.value) addSection(event.target.value); event.target.value = ""; }}>
            <option value="">Choose section…</option>
            {template.schema.sections.filter((definition) => !definition.required && (!definition.singleton || !document.sections.some((section) => section.type === definition.type))).map((definition) => <option key={definition.type} value={definition.type}>{labelFor(definition.type)}</option>)}
          </select>
        </aside>
        <section className="bmw-editor-canvas-area">
          <div className="bmw-editor-canvas-toolbar">
            <span>Live preview</span>
            <div aria-label="Preview size">
              {(["desktop", "tablet", "mobile"] as const).map((item) => <button key={item} type="button" className={viewport === item ? "active" : ""} onClick={() => setViewport(item)}>{labelFor(item)}</button>)}
            </div>
          </div>
          <div className="bmw-editor-canvas-scroll">
            <div className={"bmw-editor-canvas bmw-editor-canvas--" + viewport} style={{ width: viewportWidth }} onClick={selectFromCanvas}>
              <TemplatePreviewRenderer templateId={template.manifest.id} document={document} />
            </div>
          </div>
        </section>
        <aside className="bmw-editor-inspector">
          <p className="bmw-editor-kicker">{mode === "easy" ? "Guided editing" : "Simple editing"}</p>
          <h2>{selectedSection ? labelFor(selectedSection.type) : "Select a section"}</h2>
          {selectedSection ? <>
            <p className="bmw-editor-help">Choose a section on the canvas or from the section list, then edit its content here.</p>
            {fields.map(([key, schema]) => {
              const value = selectedSection.props[key];
              const path = "props." + key;
              const fieldId = "bmw-field-" + key;
              if (!isEditablePrimitive(value)) return null;
              return <label className="bmw-editor-field" key={key} htmlFor={fieldId}>
                <span>{labelFor(key)}</span>
                {schema.type === "boolean" ? <input id={fieldId} type="checkbox" checked={Boolean(value)} onChange={(event) => updateField(path, event.target.checked)} /> :
                  typeof value === "string" && value.length > 100 ? <textarea id={fieldId} rows={4} value={value} onChange={(event) => updateField(path, event.target.value)} /> :
                  <input id={fieldId} type={schema.type === "number" || schema.type === "integer" ? "number" : "text"} value={String(value)} onChange={(event) => updateField(path, schema.type === "number" || schema.type === "integer" ? Number(event.target.value) : event.target.value)} />}
              </label>;
            })}
            {selectedPath ? <p className="bmw-editor-selected-path">Selected canvas field: {selectedPath}</p> : null}
          </> : <p>Select a section to begin.</p>}
          <p className="bmw-editor-inspector-note">Image uploads, full collection editing, responsive style overrides and persistence are not connected in this first editor slice.</p>
        </aside>
      </div>
    </main>
  );
}
