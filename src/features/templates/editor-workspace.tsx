"use client";

import { useEffect, useMemo, useState, type MouseEvent } from "react";
import TemplatePreviewRenderer from "./template-renderers";
import PublicationControls from "./publication-controls";
import { getTemplatePackage } from "./template-registry";
import type { JsonValue, SiteDocument, TemplatePackage } from "./template-types";
import { validateTemplateDocument } from "./validate-template-document";
import { getEasyEditingGroups } from "./easy-editing-config";
import EasyDesignControls from "./easy-design-controls";
import ReadyMadeSectionPicker from "./ready-made-section-picker";
import MediaPicker from "./media-picker";
import { collectSiteAssetIds } from "@/server/media/asset-references";
import { getCollectionFieldDefault, getEnumOptionIndex, getNumericInputConstraints, parseNumericInput, resolveEnumOptionAtIndex } from "./collection-field-controls";
import { clearDraftRecovery, createDraftRecoveryRecord, readDraftRecovery, writeDraftRecovery, type DraftRecoveryRecord } from "./draft-recovery";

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
  siteId?: string;
  initialRevision?: number;
  deletionPending?: boolean;
  templatePackage?: TemplatePackage;
}

export default function TemplateEditorWorkspace({ templateId, initialDocument, siteId, initialRevision = 0, deletionPending = false, templatePackage }: TemplateEditorWorkspaceProps) {
  const template = templatePackage ?? getTemplatePackage(templateId);
  const [document, setDocument] = useState(() => clone(initialDocument));
  const [savedDocument, setSavedDocument] = useState(() => clone(initialDocument));
  const [revision, setRevision] = useState(initialRevision);
  const [saving, setSaving] = useState(false);
  const [saveConflict, setSaveConflict] = useState(false);
  const hasUnsavedChanges = JSON.stringify(document) !== JSON.stringify(savedDocument);
  const [history, setHistory] = useState<SiteDocument[]>([]);
  const [future, setFuture] = useState<SiteDocument[]>([]);
  const [numericDrafts, setNumericDrafts] = useState<Record<string, string>>({});
  const [easyGroupId, setEasyGroupId] = useState("");
  const [viewport, setViewport] = useState<Viewport>("desktop");
  const [mobilePanel, setMobilePanel] = useState<"edit" | "preview">("edit");
  const [selectedSectionId, setSelectedSectionId] = useState(initialDocument.sections[0]?.id ?? "");
  const [showSections, setShowSections] = useState(true);
  const [notice, setNotice] = useState(siteId ? "Your changes are saved only when you choose Save draft." : "Changes are local to this preview. No website draft is connected.");
  const [recoveryChecked, setRecoveryChecked] = useState(false);
  const [recoveryState, setRecoveryState] = useState<"none" | "available" | "stale">("none");
  const [recoveryRecord, setRecoveryRecord] = useState<DraftRecoveryRecord | null>(null);
  const [assetState, setAssetState] = useState<{ siteId: string; urls: Record<string, string> } | null>(null);
  const assetUrls = assetState && assetState.siteId === siteId ? assetState.urls : {};
  const protectedAssetIds = collectSiteAssetIds(document);

  useEffect(() => {
    if (!siteId) return;
    let active = true;
    let controller: AbortController | null = null;
    const loadSiteAssets = async () => {
      controller?.abort();
      const request = new AbortController();
      controller = request;
      try {
        const response = await fetch("/api/sites/" + encodeURIComponent(siteId) + "/assets", {
          cache: "no-store",
          signal: request.signal,
        });
        const result = await response.json() as { assets?: Array<{ id: string; signedUrl: string | null }> };
        if (!response.ok || !Array.isArray(result.assets)) return;
        const urls = Object.fromEntries(result.assets
          .filter((asset) => typeof asset.id === "string" && typeof asset.signedUrl === "string" && asset.signedUrl.length > 0)
          .map((asset): [string, string] => [asset.id, asset.signedUrl as string]));
        if (active) setAssetState({ siteId, urls });
      } catch {
        // Keep the last working previews if the private media request is temporarily unavailable.
      }
    };
    void loadSiteAssets();
    const refreshWhenVisible = () => {
      if (window.document.visibilityState === "visible") void loadSiteAssets();
    };
    window.addEventListener("focus", refreshWhenVisible);
    window.document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      active = false;
      controller?.abort();
      window.removeEventListener("focus", refreshWhenVisible);
      window.document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [siteId]);

  const validation = useMemo(() => template ? validateTemplateDocument(document, template) : { valid: false, issues: [{ path: "$", message: "Template not found" }] }, [document, template]);
  const selectedSection = document.sections.find((section) => section.id === selectedSectionId) ?? document.sections[0];
  const selectedDefinition = template?.schema.sections.find((section) => section.type === selectedSection?.type);
  const easyGroups = getEasyEditingGroups(templateId, document);
  const activeEasyGroup = easyGroups.find((group) => group.id === easyGroupId) ?? easyGroups.find((group) => group.sectionTypes.includes(selectedSection?.type ?? "")) ?? easyGroups[0];
  // activeEasyGroup derives from the selected section; no synchronization state is needed.
  const fields = Object.entries(selectedDefinition?.propsSchema.properties ?? {}).filter(([key, schema]) => {
    const value = selectedSection?.props[key];
    const isPickerManagedAltText = ["logoAltText", "heroImageAlt", "imageAlt"].includes(key);
    return !isPickerManagedAltText && schema.type && ["string", "number", "integer", "boolean"].includes(schema.type) && isEditablePrimitive(value);
  });
  const collections = Object.entries(selectedDefinition?.propsSchema.properties ?? {}).filter(([key, schema]) =>
    schema.type === "array" && schema.items?.type === "object" && Boolean(schema.items.properties?.id) && Array.isArray(selectedSection?.props[key])
  );
  const viewportWidth = viewport === "mobile" ? "390px" : viewport === "tablet" ? "820px" : "100%";
  const selectedOutline = selectedSection && /^[A-Za-z0-9_-]+$/.test(selectedSection.id)
    ? '[data-section-id="' + selectedSection.id + '"]{outline:2px solid #84adff;outline-offset:-2px;}'
    : "";

  useEffect(() => {
    let active = true;
    let nextState: "none" | "available" | "stale" = "none";
    let nextRecord: DraftRecoveryRecord | null = null;
    let recoveryNotice: string | null = null;

    if (siteId && template) {
      try {
        const assessment = readDraftRecovery(window.sessionStorage, {
          siteId,
          templateId: template.manifest.id,
          currentRevision: initialRevision,
        }, (candidate) => validateTemplateDocument(candidate, template).valid);
        if (assessment.status === "current" || assessment.status === "stale") {
          nextRecord = assessment.record;
          nextState = assessment.status === "current" ? "available" : "stale";
        }
      } catch {
        recoveryNotice = "Local draft recovery is unavailable in this browser. Your saved server draft is safe.";
      }
    }

    queueMicrotask(() => {
      if (!active) return;
      setRecoveryRecord(nextRecord);
      setRecoveryState(nextState);
      if (recoveryNotice) setNotice(recoveryNotice);
      setRecoveryChecked(true);
    });
    return () => { active = false; };
  }, [siteId, template, initialRevision]);

  useEffect(() => {
    if (!siteId || !recoveryChecked || !template) return;
    try {
      if (hasUnsavedChanges) {
        const record = createDraftRecoveryRecord({
          siteId,
          templateId: template.manifest.id,
          baseRevision: revision,
          document,
        });
        writeDraftRecovery(window.sessionStorage, record);
      } else if (recoveryState === "none") {
        clearDraftRecovery(window.sessionStorage, siteId);
      }
    } catch {
      queueMicrotask(() => setNotice("This tab's recovery storage is unavailable. Use Save draft to keep your work on the server."));
    }
  }, [siteId, recoveryChecked, hasUnsavedChanges, template, revision, document, recoveryState]);


  if (!template) return <main className="editor-error"><h1>Template unavailable</h1><p>This template is not registered in the trusted package registry.</p></main>;

  const saveDraft = async () => {
    if (deletionPending || !siteId || !validation.valid || saving || saveConflict || !hasUnsavedChanges) return;
    setSaving(true);
    try {
      const response = await fetch("/api/sites/" + encodeURIComponent(siteId) + "/draft", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ expectedRevision: revision, document }),
      });
      const result = await response.json() as { revision?: number; updatedAt?: string; currentRevision?: number; message?: string };
      if (response.status === 409) {
        setSaveConflict(true);
        setNotice(result.message ?? "This draft changed elsewhere. Reload the latest version before saving.");
        return;
      }
      if (!response.ok || typeof result.revision !== "number") {
        setNotice(result.message ?? "The draft could not be saved. Your local changes are still here.");
        return;
      }
      setRevision(result.revision);
      setSavedDocument(clone(document));
      setRecoveryState("none");
      setRecoveryRecord(null);
      try { clearDraftRecovery(window.sessionStorage, siteId); } catch { /* Recovery storage is best-effort. */ }
      setNotice("Draft saved · revision " + result.revision);
    } catch {
      setNotice("The draft could not be saved. Check your connection; your local changes are still here.");
    } finally {
      setSaving(false);
    }
  };

  const commit = (next: SiteDocument, message: string) => {
    if (deletionPending) return;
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

  const updateSiteField = (key: "title" | "description", value: string) => {
    commit({ ...document, site: { ...document.site, [key]: value } }, "Website details changed locally");
  };

  const updateField = (path: string, value: JsonValue) => {
    if (!selectedSection) return;
    if (selectedSection.type === "enquiry_form") {
      if (["props.nameRequired", "props.messageRequired"].includes(path)) return;
      if (path === "props.showEmail" && value === false && selectedSection.props.showPhone !== true) {
        setNotice("Keep email or phone enabled so families can receive an admissions response.");
        return;
      }
      if (path === "props.showPhone" && value === false && selectedSection.props.showEmail !== true) {
        setNotice("Keep email or phone enabled so families can receive an admissions response.");
        return;
      }
    }
    const sectionPath = "sections." + document.sections.findIndex((section) => section.id === selectedSection.id) + "." + path;
    commit(writePath(document, sectionPath, value), "Unsaved local change");
  };

  const updateCollectionField = (collectionKey: string, itemId: string, fieldKey: string, value: JsonValue) => {
    updateField("props." + collectionKey + ".@" + itemId + "." + fieldKey, value);
  };

  const updateNumericDraft = (path: string, value: string) => {
    setNumericDrafts((current) => ({ ...current, [path]: value }));
  };

  const finishNumericDraft = (path: string, rawValue: string, schema: { type?: string; minimum?: unknown; maximum?: unknown; multipleOf?: unknown }, currentValue: number, apply: (value: number) => void) => {
    setNumericDrafts((current) => {
      const next = { ...current };
      delete next[path];
      return next;
    });
    const parsed = parseNumericInput(rawValue, schema);
    if (parsed === undefined) {
      setNotice("Enter a valid number within the allowed range and step.");
      return;
    }
    if (parsed !== currentValue) apply(parsed);
  };

  const updateMediaField = (assetPath: string, altPath: string, assetId: string, altText: string, signedUrl?: string | null) => {
    if (!selectedSection) return;
    const sectionIndex = document.sections.findIndex((section) => section.id === selectedSection.id);
    const base = "sections." + sectionIndex + ".";
    if (assetId && signedUrl) setAssetState((current) => ({ siteId: siteId ?? "", urls: { ...(current && current.siteId === siteId ? current.urls : {}), [assetId]: signedUrl } }));
    commit(writePath(writePath(document, base + assetPath, assetId), base + altPath, altText), assetId ? "Image selected for this site" : "Image removed from this field");
  };

  const altTextKeyForAsset = (key: string) => ({ logoAssetId: "logoAltText", heroImageAssetId: "heroImageAlt", imageAssetId: "imageAlt" } as Record<string, string>)[key] ?? key.replace(/AssetId$/, "AltText");

  const changeCollection = (collectionKey: string, operation: "add" | "remove" | "up" | "down", itemId?: string) => {
    if (!selectedSection || !selectedDefinition) return;
    const schema = selectedDefinition.propsSchema.properties?.[collectionKey];
    const current = selectedSection.props[collectionKey];
    if (schema?.type !== "array" || schema.items?.type !== "object" || !Array.isArray(current)) return;
    const maxItems = typeof schema.maxItems === "number" ? schema.maxItems : 20;
    const minItems = typeof schema.minItems === "number" ? schema.minItems : 0;
    const next = current.slice();
    if (operation === "add") {
      if (next.length >= maxItems) { setNotice("This list has reached its " + maxItems + "-item limit."); return; }
      const properties = schema.items.properties ?? {};
      const item: Record<string, JsonValue> = {};
      for (const [key, fieldSchema] of Object.entries(properties)) {
        if (key === "id") continue;
        if (fieldSchema.default !== undefined) item[key] = fieldSchema.default as JsonValue;
        else if (fieldSchema.type === "array") item[key] = [];
        else if (fieldSchema.type === "object") item[key] = {};
        else {
          const defaultValue = getCollectionFieldDefault(fieldSchema);
          if (defaultValue === undefined) {
            setNotice("A collection item cannot be added because a numeric field has no valid default within its allowed range and step.");
            return;
          }
          item[key] = defaultValue;
        }
      }
      let generatedId = "item_" + (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID().replace(/-/g, "").slice(0, 24) : selectedSection.id + "_" + String(next.length + 1));
      while (next.some((entry) => entry && typeof entry === "object" && !Array.isArray(entry) && entry.id === generatedId)) generatedId += "_next";
      item.id = generatedId;
      next.push(item);
    } else {
      const index = next.findIndex((item) => item && typeof item === "object" && !Array.isArray(item) && item.id === itemId);
      if (index < 0) return;
      if (operation === "remove") {
        if (next.length <= minItems) { setNotice("This list must contain at least " + minItems + " items."); return; }
        next.splice(index, 1);
      } else {
        const target = index + (operation === "up" ? -1 : 1);
        if (target < 0 || target >= next.length) return;
        [next[index], next[target]] = [next[target], next[index]];
      }
    }
    const sections = document.sections.map((section) => section.id === selectedSection.id ? { ...section, props: { ...section.props, [collectionKey]: next } } : section);
    commit({ ...document, sections }, operation === "add" ? "List item added locally" : operation === "remove" ? "List item removed locally" : "List order changed locally");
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
    if (selectedSectionId === section.id && sections[0]) selectSection(sections[0].id, sections[0].type);
  };

  const addSection = (type: string) => {
    const definition = template.schema.sections.find((section) => section.type === type);
    if (!definition || definition.required || (definition.singleton && document.sections.some((section) => section.type === type))) return;
    let sectionId = "section_" + type + "_" + (document.sections.length + 1);
    let collisionSuffix = 2;
    while (document.sections.some((existing) => existing.id === sectionId)) {
      sectionId = "section_" + type + "_" + (document.sections.length + 1) + "_" + collisionSuffix;
      collisionSuffix += 1;
    }
    const section = { id: sectionId, type, enabled: true, props: clone(definition.defaultProps ?? {}) };
    const next = { ...document, sections: [...document.sections, section] };
    if (!validateTemplateDocument(next, template).valid) {
      setNotice("This section cannot be added until its required content is configured.");
      return;
    }
    commit(next, "Section added locally");
    selectSection(section.id, type);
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

  const selectSection = (sectionId: string, sectionType?: string) => {
    setSelectedSectionId(sectionId);
    const section = document.sections.find((item) => item.id === sectionId);
    const matchingGroup = easyGroups.find((group) => group.sectionTypes.includes(sectionType ?? section?.type ?? ""));
    if (matchingGroup) setEasyGroupId(matchingGroup.id);
  };

  const selectFromCanvas = (event: MouseEvent<HTMLDivElement>) => {
    const clickedElement = event.target as HTMLElement;
    if (clickedElement.closest("a")) event.preventDefault();
    const target = clickedElement.closest<HTMLElement>("[data-section-id]");
    const sectionId = target?.dataset.sectionId;
    if (sectionId) selectSection(sectionId);
  };

  return (
    <main className={"bmw-editor" + " bmw-editor--mobile-" + mobilePanel}>
      <header className="bmw-editor-topbar">
        <div className="bmw-editor-brand"><span>BRINGMYWEB</span><strong>{template.manifest.name}</strong></div>
        <div className="bmw-editor-actions">
          <span className={validation.valid ? "bmw-editor-valid" : "bmw-editor-invalid"}>{validation.valid ? "Document valid" : "Needs attention"}</span>
          <button type="button" onClick={undo} disabled={deletionPending || !history.length}>Undo</button>
          <button type="button" onClick={redo} disabled={deletionPending || !future.length}>Redo</button>
          {siteId ? <button type="button" onClick={saveDraft} disabled={deletionPending || !hasUnsavedChanges || saving || saveConflict || !validation.valid}>{saving ? "Saving…" : "Save draft"}</button> : null}
          {saveConflict ? <button type="button" onClick={() => window.location.reload()}>Reload latest</button> : null}
          {!siteId ? <button type="button" className="bmw-editor-exit" onClick={() => setNotice("This preview has no saved draft to exit to.")}>Preview only</button> : null}
        </div>
      </header>

      <fieldset className="bmw-editor-lock" disabled={deletionPending}>
      <div className="bmw-editor-notice" role="status">{deletionPending ? "Editing is paused while this website has a pending deletion request." : notice}</div>
      {siteId ? <PublicationControls siteId={siteId} draftRevision={revision} hasUnsavedChanges={hasUnsavedChanges} saving={saving} documentValid={validation.valid} disabled={deletionPending} /> : null}
      {siteId && recoveryState === "available" && recoveryRecord ? <section className="bmw-editor-recovery" aria-label="Recovered local draft">
        <div><strong>Unsaved local changes found</strong><p>Saved in this tab on {new Date(recoveryRecord.savedAt).toLocaleString()}. Its base revision matches the current server draft (revision {revision}).</p></div>
        <div><button type="button" onClick={() => {
          if (recoveryRecord.baseRevision !== revision || !validateTemplateDocument(recoveryRecord.document, template).valid) {
            setRecoveryState("stale");
            setNotice("This recovery snapshot no longer matches the current draft revision.");
            return;
          }
          setHistory((items) => [...items.slice(-49), clone(document)]);
          setFuture([]);
          setDocument(clone(recoveryRecord.document));
          setSelectedSectionId(recoveryRecord.document.sections[0]?.id ?? "");
          setRecoveryState("none");
          setRecoveryRecord(null);
          setNotice("Local changes restored. Review them and choose Save draft when ready.");
        }}>Restore local changes</button><button type="button" className="secondary" onClick={() => {
          try { clearDraftRecovery(window.sessionStorage, siteId); } catch { /* Best-effort cleanup. */ }
          setRecoveryState("none");
          setRecoveryRecord(null);
          setNotice("Local recovery snapshot discarded. The saved server draft was not changed.");
        }}>Discard recovery</button></div>
      </section> : null}
      {siteId && recoveryState === "stale" && recoveryRecord ? <section className="bmw-editor-recovery bmw-editor-recovery--stale" aria-label="Outdated local recovery">
        <div><strong>Older local recovery snapshot</strong><p>This browser snapshot is based on revision {recoveryRecord.baseRevision}, but the server draft is now revision {revision}. Restoring it will replace the current editor contents locally; nothing is sent to the server until you review and choose Save draft. Compare the content carefully before saving because newer server edits may be overwritten.</p></div>
        <div><button type="button" onClick={() => {
          if (!validateTemplateDocument(recoveryRecord.document, template).valid) {
            setNotice("This recovery snapshot is no longer valid for the current template and cannot be restored.");
            return;
          }
          setHistory((items) => [...items.slice(-49), clone(document)]);
          setFuture([]);
          setDocument(clone(recoveryRecord.document));
          setSelectedSectionId(recoveryRecord.document.sections[0]?.id ?? "");
          setRecoveryState("none");
          setRecoveryRecord(null);
          try { clearDraftRecovery(window.sessionStorage, siteId); } catch { /* The recovery effect will retry with the restored document. */ }
          setNotice("Older local work restored as unsaved changes. Review it against the latest server draft before choosing Save draft.");
        }}>Restore older local work</button><button type="button" className="secondary" onClick={() => {
          try { clearDraftRecovery(window.sessionStorage, siteId); } catch { /* Best-effort cleanup. */ }
          setRecoveryState("none");
          setRecoveryRecord(null);
          setNotice("Outdated local recovery discarded. The latest server draft remains unchanged.");
        }}>Discard outdated recovery</button></div>
      </section> : null}
      <nav className="bmw-editor-easy-nav" aria-label={template.manifest.id === "tpl_biostudio_v1" ? "Storefront editing areas" : "Website editing areas"}>
        {easyGroups.map((group) => <button key={group.id} type="button" className={activeEasyGroup?.id === group.id ? "active" : ""} aria-pressed={activeEasyGroup?.id === group.id} onClick={() => {
          setEasyGroupId(group.id);
          const nextSection = document.sections.find((section) => group.sectionTypes.includes(section.type));
          if (nextSection) setSelectedSectionId(nextSection.id);
        }}><strong>{group.label}</strong><small>{group.description}</small></button>)}
      </nav>
      <nav className="bmw-editor-mobile-nav" aria-label="Editor workspace">
        <button type="button" className={mobilePanel === "edit" ? "active" : ""} aria-pressed={mobilePanel === "edit"} onClick={() => setMobilePanel("edit")}>Edit</button>
        <button type="button" className={mobilePanel === "preview" ? "active" : ""} aria-pressed={mobilePanel === "preview"} onClick={() => setMobilePanel("preview")}>Preview</button>
      </nav>
      <div className="bmw-editor-layout">
        <aside className="bmw-editor-sidebar">
          <div className="bmw-editor-sidebar-heading"><h2>Sections</h2><button type="button" onClick={() => setShowSections((value) => !value)}>{showSections ? "Hide" : "Show"}</button></div>
          {showSections ? <ol className="bmw-editor-section-list">
            {document.sections.map((section, index) => <li key={section.id}>
              <button type="button" className={selectedSection?.id === section.id ? "selected" : ""} onClick={() => selectSection(section.id)}>
                <span>{labelFor(section.type)}</span><small>{section.enabled ? "Visible" : "Hidden"}</small>
              </button>
              <div className="bmw-editor-section-actions">
                <button type="button" aria-label={`Move ${section.type} up`} disabled={index === 0} onClick={() => moveSection(index, -1)}>↑</button>
                <button type="button" aria-label={`Move ${section.type} down`} disabled={index === document.sections.length - 1} onClick={() => moveSection(index, 1)}>↓</button>
                <button type="button" onClick={() => toggleSection(index)} disabled={Boolean(template.schema.sections.find((item) => item.type === section.type)?.required)}>{section.enabled ? "Hide" : "Show"}</button>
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
            <div className={"bmw-editor-canvas bmw-editor-canvas--" + viewport} data-selected-section={selectedSection?.id ?? ""} style={{ width: viewportWidth }} tabIndex={0} role="region" aria-label="Visual editor canvas" onClick={selectFromCanvas}>
              <style>{selectedOutline}</style>
              <TemplatePreviewRenderer templateId={template.manifest.id} document={document} assetUrls={assetUrls} />
            </div>
          </div>
        </section>
        <aside className="bmw-editor-inspector">
          <section className="bmw-editor-site-details" aria-label="Website details">
            <h3>Website details</h3>
            <p className="bmw-editor-help">These details are saved with your website draft and are separate from the section headings below.</p>
            <label className="bmw-editor-field" htmlFor="bmw-site-title">
              <span>Website title</span>
              <input id="bmw-site-title" type="text" maxLength={120} value={document.site.title}
                onChange={(event) => updateSiteField("title", event.target.value)} />
            </label>
            <label className="bmw-editor-field" htmlFor="bmw-site-description">
              <span>Website description</span>
              <textarea id="bmw-site-description" rows={3} maxLength={320} value={document.site.description}
                onChange={(event) => updateSiteField("description", event.target.value)} />
            </label>
          </section>
          <p className="bmw-editor-kicker">Guided editing</p>
          <h2>{selectedSection ? labelFor(selectedSection.type) : "Select a section"}</h2>
          {activeEasyGroup && (activeEasyGroup.id === "design" || activeEasyGroup.id === "colours") ? <EasyDesignControls templateId={template.manifest.id} document={document} panel={activeEasyGroup.id} onChange={(next, message) => commit(next, message)} /> : selectedSection ? <>
            <p className="bmw-editor-help">Choose a section on the canvas or from the section list, then edit its content here.</p>
            {fields.map(([key, schema]) => {
              const value = selectedSection.props[key];
              const path = "props." + key;
              const fieldId = "bmw-field-" + key;
              if (!isEditablePrimitive(value)) return null;
              if (/AssetId$/i.test(key)) {
                const altKey = altTextKeyForAsset(key);
                return <MediaPicker key={key} siteId={siteId} label={labelFor(key)} assetId={String(value)} previewUrl={assetUrls[String(value)]} protectedAssetIds={protectedAssetIds} altText={String(selectedSection.props[altKey] ?? "")}>
                  onChange={(assetId, altText, signedUrl) => updateMediaField(path, "props." + altKey, assetId, altText, signedUrl)} />;
              }
              return <label className="bmw-editor-field" key={key} htmlFor={fieldId}>
                <span>{labelFor(key)}</span>
                {schema.type === "boolean" ? <input id={fieldId} type="checkbox" checked={Boolean(value)} disabled={selectedSection.type === "enquiry_form" && ["nameRequired", "messageRequired"].includes(key)} onChange={(event) => updateField(path, event.target.checked)} /> :
                  Array.isArray(schema.enum) ? <select id={fieldId} value={String(getEnumOptionIndex(schema.enum, value))} onChange={(event) => {
                    const selected = resolveEnumOptionAtIndex(schema.enum ?? [], event.target.value);
                    if (selected !== undefined) updateField(path, selected);
                  }}>{schema.enum.map((option, index) => isEditablePrimitive(option) ? <option key={typeof option + ":" + String(option) + ":" + index} value={String(index)}>{labelFor(String(option))}</option> : null)}</select> :
                  typeof value === "string" && (value.length > 100 || (schema.maxLength ?? 0) >= 240) ? <textarea id={fieldId} rows={4} maxLength={schema.maxLength} value={value} onChange={(event) => updateField(path, event.target.value)} /> :
                  schema.type === "number" || schema.type === "integer" ? (() => {
                    const constraints = getNumericInputConstraints(schema);
                    return <input id={fieldId} type="number" min={constraints.min} max={constraints.max} step={constraints.step}
                      value={numericDrafts[path] ?? String(value)}
                      onChange={(event) => updateNumericDraft(path, event.target.value)}
                      onBlur={(event) => finishNumericDraft(path, event.currentTarget.value, schema, Number(value), (next) => updateField(path, next))} />;
                  })() : <input id={fieldId} type="text" maxLength={schema.maxLength} value={String(value)} onChange={(event) => updateField(path, event.target.value)} />}
              </label>;
            })}

            {collections.map(([collectionKey, schema]) => {
              const items = selectedSection.props[collectionKey] as JsonValue[];
              const properties = schema.items?.properties ?? {};
              const editable = Object.entries(properties).filter(([key, fieldSchema]) => key !== "id" && !(key === "altText" && Boolean(properties.assetId)) && ["string", "number", "integer", "boolean"].includes(fieldSchema.type ?? ""));
              return <section className="bmw-editor-collection" key={collectionKey}>
                <div className="bmw-editor-collection-heading"><strong>{labelFor(collectionKey)}</strong><button type="button" aria-label={"Add item to " + labelFor(collectionKey)} onClick={() => changeCollection(collectionKey, "add")} disabled={items.length >= (schema.maxItems ?? 20)}>Add item</button></div>
                <p className="bmw-editor-collection-count">{items.length} / {schema.maxItems ?? 20} items</p>
                {items.map((item, index) => {
                  if (!item || typeof item !== "object" || Array.isArray(item)) return null;
                  const record = item as Record<string, JsonValue>;
                  const itemId = String(record.id ?? index);
                  const titleKey = ["title", "name", "label", "question", "quote", "heading", "value"].find((key) => typeof record[key] === "string");
                  const title = titleKey ? String(record[titleKey]) : "Item " + (index + 1);
                  return <details className="bmw-editor-collection-item" key={itemId}>
                    <summary>{title || "Untitled item"}</summary>
                    <div className="bmw-editor-section-actions">
                      <button type="button" aria-label={"Move " + title + " up"} disabled={index === 0} onClick={() => changeCollection(collectionKey, "up", itemId)}>Move up</button>
                      <button type="button" aria-label={"Move " + title + " down"} disabled={index === items.length - 1} onClick={() => changeCollection(collectionKey, "down", itemId)}>Move down</button>
                      <button type="button" aria-label={"Remove " + title} disabled={items.length <= (schema.minItems ?? 0)} onClick={() => changeCollection(collectionKey, "remove", itemId)}>Remove</button>
                    </div>
                    {editable.map(([fieldKey, fieldSchema]) => {
                      const value = record[fieldKey];
                      const numericConstraints = getNumericInputConstraints(fieldSchema);
                      const id = "bmw-collection-" + collectionKey + "-" + itemId + "-" + fieldKey;
                      if (!isEditablePrimitive(value)) return null;
                      if (/assetId$/i.test(fieldKey)) {
                        return <MediaPicker key={fieldKey} siteId={siteId} label={labelFor(title) + " image"} assetId={String(value)} previewUrl={assetUrls[String(value)]} protectedAssetIds={protectedAssetIds} altText={String(record.altText ?? "")}>
                          onChange={(assetId, altText, signedUrl) => {
                            if (assetId && signedUrl) setAssetState((current) => ({ siteId: siteId ?? "", urls: { ...(current && current.siteId === siteId ? current.urls : {}), [assetId]: signedUrl } }));
                            const sectionIndex = document.sections.findIndex((section) => section.id === selectedSection.id);
                            const base = "sections." + sectionIndex + ".props." + collectionKey + ".@" + itemId + ".";
                            const next = writePath(writePath(document, base + fieldKey, assetId), base + "altText", altText);
                            commit(next, assetId ? "Image selected for this item" : "Image removed from this item");
                          }} />;
                      }
                      return <label className="bmw-editor-field" key={fieldKey} htmlFor={id}>
                        <span>{labelFor(fieldKey)}</span>
                        {fieldSchema.type === "boolean" ? <input id={id} type="checkbox" checked={Boolean(value)} onChange={(event) => updateCollectionField(collectionKey, itemId, fieldKey, event.target.checked)} /> :
                          Array.isArray(fieldSchema.enum) ? <select id={id} value={String(getEnumOptionIndex(fieldSchema.enum, value))} onChange={(event) => {
                            const selected = resolveEnumOptionAtIndex(fieldSchema.enum ?? [], event.target.value);
                            if (selected !== undefined) updateCollectionField(collectionKey, itemId, fieldKey, selected);
                          }}>{fieldSchema.enum.map((option, index) => isEditablePrimitive(option) ? <option key={typeof option + ":" + String(option) + ":" + index} value={String(index)}>{labelFor(String(option))}</option> : null)}</select> :
                          typeof value === "string" && (value.length > 120 || /description|body|quote|answer|caption/i.test(fieldKey)) ? <textarea id={id} rows={3} maxLength={fieldSchema.maxLength} value={value} onChange={(event) => updateCollectionField(collectionKey, itemId, fieldKey, event.target.value)} /> :
                          fieldSchema.type === "number" || fieldSchema.type === "integer" ? (() => {
                            const numericPath = "props." + collectionKey + ".@" + itemId + "." + fieldKey;
                            return <input id={id} type="number" min={numericConstraints.min} max={numericConstraints.max} step={numericConstraints.step}
                              value={numericDrafts[numericPath] ?? String(value)}
                              onChange={(event) => updateNumericDraft(numericPath, event.target.value)}
                              onBlur={(event) => finishNumericDraft(numericPath, event.currentTarget.value, fieldSchema, Number(value), (next) => updateCollectionField(collectionKey, itemId, fieldKey, next))} />;
                          })() : <input id={id} type="text" maxLength={fieldSchema.maxLength} value={String(value)} onChange={(event) => updateCollectionField(collectionKey, itemId, fieldKey, event.target.value)} />}
                      </label>;;
                    })}
                  </details>;
                })}
              </section>;
            })}
          </> : <p>Select a section to begin.</p>}
          {selectedSection ? <ReadyMadeSectionPicker key={selectedSection.id} templateId={template.manifest.id} document={document} assetUrls={assetUrls} sectionId={selectedSection.id} onApply={(next, message) => commit(next, message)} /> : null}
          {selectedSection?.type === "enquiry_form" ? <p className="bmw-editor-help">Name and message remain required fields for a usable admission enquiry. You can choose whether email and phone are shown; at least one contact method must stay enabled.</p> : null}
          <p className="bmw-editor-inspector-note">Easy Editor changes are schema-validated; saved drafts use versioned snapshots and reject stale revisions. Publication history is immutable.</p>
        </aside>
      </div>
      </fieldset>
    </main>
  );
}
