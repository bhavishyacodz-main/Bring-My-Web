"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, MouseEvent, PointerEvent } from "react";
import TemplatePreviewRenderer from "./template-renderers";
import { getTemplatePackage } from "./template-registry";
import type { JsonValue, SiteDocument } from "./template-types";
import { validateTemplateDocument } from "./validate-template-document";
import { getEasyEditingGroups } from "./easy-editing-config";
import EasyDesignControls from "./easy-design-controls";
import AdvancedEditorControls from "./advanced-editor-controls";
import { getAdjacentElementPath, getCanvasResizeEdges, getKeyboardLayoutPatch, isAdvancedSectionLocked, resolveElementLayout, snapCanvasValue, updateElementLayout } from "./advanced-editor-model";
import { applyProfessionalOperation } from "./professional-editor-model";
import { clearDraftRecovery, createDraftRecoveryRecord, readDraftRecovery, writeDraftRecovery, type DraftRecoveryRecord } from "./draft-recovery";

type Mode = "easy" | "simple" | "advanced" | "professional";
type Viewport = "desktop" | "tablet" | "mobile";
type ResizeEdges = ReturnType<typeof getCanvasResizeEdges>;
type CanvasDrag = { sectionId: string; path: string; target: HTMLElement; kind: "move" | "resize"; edges: ResizeEdges; startX: number; startY: number; originX: number; originY: number; originWidth: number; originHeight: number; pointerId: number };
type SnapGuides = { x: number | null; y: number | null };
type CanvasElementOption = { sectionId: string; path: string; label: string };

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
}

export default function TemplateEditorWorkspace({ templateId, initialDocument, siteId, initialRevision = 0 }: TemplateEditorWorkspaceProps) {
  const template = getTemplatePackage(templateId);
  const [document, setDocument] = useState(() => clone(initialDocument));
  const [savedDocument, setSavedDocument] = useState(() => clone(initialDocument));
  const [revision, setRevision] = useState(initialRevision);
  const [saving, setSaving] = useState(false);
  const [saveConflict, setSaveConflict] = useState(false);
  const hasUnsavedChanges = JSON.stringify(document) !== JSON.stringify(savedDocument);
  const [history, setHistory] = useState<SiteDocument[]>([]);
  const [future, setFuture] = useState<SiteDocument[]>([]);
  const [mode, setMode] = useState<Mode>("simple");
  const [easyGroupId, setEasyGroupId] = useState("");
  const [viewport, setViewport] = useState<Viewport>("desktop");
  const [selectedSectionId, setSelectedSectionId] = useState(initialDocument.sections[0]?.id ?? "");
  const [selectedPath, setSelectedPath] = useState("");
  const [canvasElements, setCanvasElements] = useState<CanvasElementOption[]>([]);
  const [showSections, setShowSections] = useState(true);
  const [notice, setNotice] = useState(siteId ? "Your changes are saved only when you choose Save draft." : "Changes are local to this preview. No website draft is connected.");
  const canvasDrag = useRef<CanvasDrag | null>(null);
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const [snapGuides, setSnapGuides] = useState<SnapGuides>({ x: null, y: null });
  const [recoveryChecked, setRecoveryChecked] = useState(false);
  const [recoveryState, setRecoveryState] = useState<"none" | "available" | "stale">("none");
  const [recoveryRecord, setRecoveryRecord] = useState<DraftRecoveryRecord | null>(null);

  const validation = useMemo(() => template ? validateTemplateDocument(document, template) : { valid: false, issues: [{ path: "$", message: "Template not found" }] }, [document, template]);
  const selectedSection = document.sections.find((section) => section.id === selectedSectionId) ?? document.sections[0];
  const selectedDefinition = template?.schema.sections.find((section) => section.type === selectedSection?.type);
  const easyGroups = getEasyEditingGroups(templateId, document);
  const activeEasyGroup = easyGroups.find((group) => group.id === easyGroupId) ?? easyGroups.find((group) => group.sectionTypes.includes(selectedSection?.type ?? "")) ?? easyGroups[0];
  const fields = Object.entries(selectedDefinition?.propsSchema.properties ?? {}).filter(([key, schema]) => {
    const value = selectedSection?.props[key];
    return schema.type && ["string", "number", "integer", "boolean"].includes(schema.type) && isEditablePrimitive(value);
  });
  const collections = Object.entries(selectedDefinition?.propsSchema.properties ?? {}).filter(([key, schema]) =>
    schema.type === "array" && schema.items?.type === "object" && Boolean(schema.items.properties?.id) && Array.isArray(selectedSection?.props[key])
  );
  const viewportWidth = viewport === "mobile" ? "390px" : viewport === "tablet" ? "820px" : "100%";
  const selectedOutline = selectedSection && /^[A-Za-z0-9_-]+$/.test(selectedSection.id)
    ? '[data-section-id="' + selectedSection.id + '"]{outline:2px solid #84adff;outline-offset:-2px;}'
    : "";
  const selectedElementOutline = selectedPath && /^[A-Za-z0-9_.@-]+$/.test(selectedPath)
    ? '[data-av-path="' + selectedPath + '"]{outline:2px solid #fdb022;outline-offset:2px;position:relative;cursor:grab;}[data-av-path="' + selectedPath + '"]::after{content:"";position:absolute;inset:0;pointer-events:none;background:radial-gradient(circle at 0 0,#1570ef 0 4px,transparent 5px),radial-gradient(circle at 50% 0,#1570ef 0 4px,transparent 5px),radial-gradient(circle at 100% 0,#1570ef 0 4px,transparent 5px),radial-gradient(circle at 0 50%,#1570ef 0 4px,transparent 5px),radial-gradient(circle at 100% 50%,#1570ef 0 4px,transparent 5px),radial-gradient(circle at 0 100%,#1570ef 0 4px,transparent 5px),radial-gradient(circle at 50% 100%,#1570ef 0 4px,transparent 5px),radial-gradient(circle at 100% 100%,#1570ef 0 4px,transparent 5px);}'
    : "";

  useEffect(() => {
    let active = true;
    let nextState: "none" | "available" | "stale" = "none";
    let nextRecord: DraftRecoveryRecord | null = null;
    let recoveryNotice: string | null = null;

    if (siteId && template) {
      try {
        const assessment = readDraftRecovery(window.localStorage, {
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
        writeDraftRecovery(window.localStorage, record);
      } else if (recoveryState === "none") {
        clearDraftRecovery(window.localStorage, siteId);
      }
    } catch {
      queueMicrotask(() => setNotice("Browser recovery storage is unavailable. Use Save draft to keep your work on the server."));
    }
  }, [siteId, recoveryChecked, hasUnsavedChanges, template, revision, document, recoveryState]);

  useEffect(() => {
    if (mode !== "advanced" || !canvasRef.current || !selectedSectionId) {
      setCanvasElements([]);
      return;
    }
    const registeredSections = new Set(document.sections.map((section) => section.id));
    const seen = new Set<string>();
    const inventory: CanvasElementOption[] = [];
    const nodes = Array.from(canvasRef.current.querySelectorAll<HTMLElement>("[data-av-path^='props.']"));
    for (const node of nodes) {
      const path = node.dataset.avPath ?? "";
      const ownerSectionId = node.closest<HTMLElement>("[data-section-id]")?.dataset.sectionId ?? "";
      const key = ownerSectionId + "::" + path;
      if (!path || !registeredSections.has(ownerSectionId) || seen.has(key) || node.closest('[hidden], [aria-hidden="true"]') || node.getClientRects().length === 0) continue;
      seen.add(key);
      const visibleText = (node.getAttribute("aria-label") || node.getAttribute("alt") || node.textContent || "").replace(/\\s+/g, " ").trim();
      const fallback = labelFor(path.split(".").at(-1) ?? "element");
      inventory.push({ sectionId: ownerSectionId, path, label: visibleText ? visibleText.slice(0, 56) : fallback });
    }
    setCanvasElements(inventory);
  }, [document, mode, selectedSectionId]);

  if (!template) return <main className="editor-error"><h1>Template unavailable</h1><p>This template is not registered in the trusted package registry.</p></main>;

  const saveDraft = async () => {
    if (!siteId || !validation.valid || saving || saveConflict || !hasUnsavedChanges) return;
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
      try { clearDraftRecovery(window.localStorage, siteId); } catch { /* Recovery storage is best-effort. */ }
      setNotice("Draft saved · revision " + result.revision);
    } catch {
      setNotice("The draft could not be saved. Check your connection; your local changes are still here.");
    } finally {
      setSaving(false);
    }
  };

  const commit = (next: SiteDocument, message: string) => {
    for (const section of document.sections) {
      if (!isAdvancedSectionLocked(document, section.id)) continue;
      const updated = next.sections.find((item) => item.id === section.id);
      if (!updated || JSON.stringify(updated) !== JSON.stringify(section)) {
        setNotice("Unlock this section before changing its content or structure.");
        return;
      }
    }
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
    if (isAdvancedSectionLocked(document, selectedSection.id)) { setNotice("Unlock this section before editing its content."); return; }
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
    if (mode === "professional") {
      try {
        commit(applyProfessionalOperation(document, template, {
          type: "set-section-property", sectionId: selectedSection.id, path, value
        }), "Professional operation validated locally");
      } catch (error) {
        setNotice(error instanceof Error ? error.message : "This Professional operation could not be applied.");
      }
      return;
    }
    const sectionPath = "sections." + document.sections.findIndex((section) => section.id === selectedSection.id) + "." + path;
    commit(writePath(document, sectionPath, value), "Unsaved local change");
  };

  const updateCollectionField = (collectionKey: string, itemId: string, fieldKey: string, value: JsonValue) => {
    updateField("props." + collectionKey + ".@" + itemId + "." + fieldKey, value);
  };

  const changeCollection = (collectionKey: string, operation: "add" | "remove" | "up" | "down", itemId?: string) => {
    if (!selectedSection || !selectedDefinition) return;
    if (isAdvancedSectionLocked(document, selectedSection.id)) { setNotice("Unlock this section before changing its content."); return; }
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
        else if (fieldSchema.type === "boolean") item[key] = false;
        else if (fieldSchema.type === "number" || fieldSchema.type === "integer") item[key] = 0;
        else if (fieldSchema.type === "array") item[key] = [];
        else if (fieldSchema.type === "object") item[key] = {};
        else item[key] = "";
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
    if (isAdvancedSectionLocked(document, document.sections[index]?.id ?? "")) { setNotice("Unlock this section before moving it."); return; }
    const target = index + direction;
    if (target < 0 || target >= document.sections.length) return;
    if (mode === "professional") {
      try {
        commit(applyProfessionalOperation(document, template, {
          type: "move-section", sectionId: document.sections[index].id, direction: direction < 0 ? "up" : "down"
        }), "Professional section-order operation validated locally");
      } catch (error) {
        setNotice(error instanceof Error ? error.message : "This section-order operation could not be applied.");
      }
      return;
    }
    const sections = document.sections.slice();
    [sections[index], sections[target]] = [sections[target], sections[index]];
    commit({ ...document, sections }, "Section order changed locally");
  };

  const toggleSection = (index: number) => {
    if (isAdvancedSectionLocked(document, document.sections[index]?.id ?? "")) { setNotice("Unlock this section before changing its visibility."); return; }
    if (mode === "professional") {
      try {
        commit(applyProfessionalOperation(document, template, {
          type: "set-section-enabled", sectionId: document.sections[index].id, enabled: !document.sections[index].enabled
        }), "Professional section-visibility operation validated locally");
      } catch (error) {
        setNotice(error instanceof Error ? error.message : "This visibility operation could not be applied.");
      }
      return;
    }
    const sections = document.sections.map((section, position) => position === index ? { ...section, enabled: !section.enabled } : section);
    commit({ ...document, sections }, "Section visibility changed locally");
  };

  const removeSection = (index: number) => {
    if (isAdvancedSectionLocked(document, document.sections[index]?.id ?? "")) { setNotice("Unlock this section before removing it."); return; }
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

  const selectCanvasSection = (nextSectionId: string) => {
    setSelectedSectionId(nextSectionId);
    setSelectedPath("");
    const target = Array.from(canvasRef.current?.querySelectorAll<HTMLElement>("[data-section-id]") ?? []).find((node) => node.dataset.sectionId === nextSectionId);
    target?.scrollIntoView({ block: "nearest", inline: "nearest" });
  };

  const selectCanvasElement = (path: string, ownerSectionId: string) => {
    setSelectedSectionId(ownerSectionId);
    setSelectedPath(path);
    const target = Array.from(canvasRef.current?.querySelectorAll<HTMLElement>("[data-av-path]") ?? []).find((node) =>
      node.dataset.avPath === path &&
      node.closest<HTMLElement>("[data-section-id]")?.dataset.sectionId === ownerSectionId &&
      !node.closest('[hidden], [aria-hidden="true"]')
    );
    target?.scrollIntoView({ block: "nearest", inline: "nearest" });
    canvasRef.current?.focus();
  };

  const selectAdjacentCanvasElement = (direction: "previous" | "next") => {
    if (mode !== "advanced" || !canvasRef.current) return;
    const nextPath = getAdjacentElementPath(canvasElements.filter((item) => item.sectionId === selectedSectionId).map((item) => item.path), selectedPath, direction);
    if (!nextPath) {
      setNotice(direction === "next" ? "You are at the last editable element in this section." : "You are at the first editable element in this section.");
      return;
    }
    setSelectedPath(nextPath);
    setNotice("Selected " + labelFor(nextPath.split(".").at(-1) ?? "element") + " in " + labelFor(selectedSection?.type ?? "section") + ". Use arrow keys to move it, Shift plus arrow for larger steps, or Alt plus arrow to resize.");
    canvasRef.current.focus();
  };

  const handleCanvasKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (mode !== "advanced" || !selectedSectionId || !selectedPath) return;
    if (event.target !== event.currentTarget) return;
    const section = document.sections.find((item) => item.id === selectedSectionId);
    if (!section || isAdvancedSectionLocked(document, section.id)) return;
    const step = event.shiftKey ? 8 : 1;
    const current = resolveElementLayout(document, section.id, selectedPath, viewport);
    const patch = getKeyboardLayoutPatch(event.key, current, step, event.altKey);
    if (!patch) return;
    event.preventDefault();
    try {
      commit(updateElementLayout(document, section.id, selectedPath, patch, viewport),
        event.altKey ? "Element resized with keyboard controls" : "Element moved with keyboard controls");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "That keyboard layout change could not be applied.");
    }
  };

  const selectFromCanvas = (event: MouseEvent<HTMLDivElement>) => {
    const target = (event.target as HTMLElement).closest<HTMLElement>("[data-av-path], [data-section-id]");
    if (!target) return;
    event.currentTarget.focus();
    const sectionNode = target.closest<HTMLElement>("[data-section-id]");
    const sectionId = sectionNode?.dataset.sectionId;
    if (sectionId) setSelectedSectionId(sectionId);
    const path = target.dataset.avPath;
    setSelectedPath(path ?? "");
  };
  
  const beginCanvasDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (mode !== "advanced" || event.button !== 0) return;
    const target = (event.target as HTMLElement).closest<HTMLElement>("[data-av-path]");
    if (!target) return;
    const sectionId = target.closest<HTMLElement>("[data-section-id]")?.dataset.sectionId;
    const path = target.dataset.avPath;
    if (!sectionId || !path) return;
    if (isAdvancedSectionLocked(document, sectionId)) {
      setSelectedSectionId(sectionId);
      setSelectedPath(path);
      setNotice("Unlock this section before changing its layout.");
      return;
    }
    const rect = target.getBoundingClientRect();
    const scale = rect.width / Math.max(target.offsetWidth, 1);
    const edges = getCanvasResizeEdges(rect, event.clientX, event.clientY, 16 * (scale || 1));
    const isResize = edges.top || edges.right || edges.bottom || edges.left;
    const layout = resolveElementLayout(document, sectionId, path, viewport);
    canvasDrag.current = {
      sectionId, path, target, kind: isResize ? "resize" : "move", edges,
      startX: event.clientX, startY: event.clientY,
      originX: layout.x ?? 0, originY: layout.y ?? 0,
      originWidth: layout.width ?? rect.width / (scale || 1),
      originHeight: layout.height ?? rect.height / (scale || 1),
      pointerId: event.pointerId
    };
    setSelectedSectionId(sectionId);
    setSelectedPath(path);
    setSnapGuides({ x: null, y: null });
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  };

  const getLiveAlignmentGuides = (event: PointerEvent<HTMLDivElement>, drag: CanvasDrag): SnapGuides => {
    if (drag.kind !== "move") return { x: null, y: null };
    const canvasBounds = event.currentTarget.getBoundingClientRect();
    const factor = canvasBounds.width / Math.max(event.currentTarget.offsetWidth, 1) || 1;
    const rect = drag.target.getBoundingClientRect();
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    const left = rect.left + dx;
    const top = rect.top + dy;
    const centerX = left + rect.width / 2;
    const centerY = top + rect.height / 2;
    const right = left + rect.width;
    const bottom = top + rect.height;
    let bestX = 8;
    let bestY = 8;
    let guideX: number | null = null;
    let guideY: number | null = null;
    const siblings = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("[data-av-path]")).filter((node) =>
      node !== drag.target && node.closest("[data-section-id]")?.getAttribute("data-section-id") === drag.sectionId
    );
    for (const sibling of siblings) {
      const other = sibling.getBoundingClientRect();
      const xValues = [other.left - left, other.right - right, other.left + other.width / 2 - centerX];
      const yValues = [other.top - top, other.bottom - bottom, other.top + other.height / 2 - centerY];
      for (const delta of xValues) if (Math.abs(delta) < bestX) { bestX = Math.abs(delta); guideX = (left + delta - canvasBounds.left) / factor; }
      for (const delta of yValues) if (Math.abs(delta) < bestY) { bestY = Math.abs(delta); guideY = (top + delta - canvasBounds.top) / factor; }
    }
    return { x: guideX, y: guideY };
  };

  const updateCanvasDragPreview = (event: PointerEvent<HTMLDivElement>) => {
    const drag = canvasDrag.current;
    if (!drag) {
      if (mode !== "advanced") { event.currentTarget.style.cursor = ""; return; }
      const target = (event.target as HTMLElement).closest<HTMLElement>("[data-av-path]");
      if (!target) { event.currentTarget.style.cursor = ""; return; }
      const rect = target.getBoundingClientRect();
      const scale = rect.width / Math.max(target.offsetWidth, 1) || 1;
      const edges = getCanvasResizeEdges(rect, event.clientX, event.clientY, Math.min(16 * scale, 64));
      if ((edges.top && edges.left) || (edges.bottom && edges.right)) event.currentTarget.style.cursor = "nwse-resize";
      else if ((edges.top && edges.right) || (edges.bottom && edges.left)) event.currentTarget.style.cursor = "nesw-resize";
      else if (edges.left || edges.right) event.currentTarget.style.cursor = "ew-resize";
      else if (edges.top || edges.bottom) event.currentTarget.style.cursor = "ns-resize";
      else event.currentTarget.style.cursor = "grab";
      return;
    }
    if (drag.pointerId !== event.pointerId) return;
    event.currentTarget.style.cursor = drag.kind === "resize" ? "nwse-resize" : "grabbing";
    setSnapGuides(getLiveAlignmentGuides(event, drag));
  };

  const finishCanvasDrag = (event: PointerEvent<HTMLDivElement>) => {
    const drag = canvasDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    canvasDrag.current = null;
    event.currentTarget.style.cursor = "grab";
    const canvasBounds = event.currentTarget.getBoundingClientRect();
    const canvasScale = canvasBounds.width / Math.max(event.currentTarget.offsetWidth, 1);
    const scale = canvasScale || 1;
    const dx = (event.clientX - drag.startX) / scale;
    const dy = (event.clientY - drag.startY) / scale;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) { setSnapGuides({ x: null, y: null }); return; }
    try {
      if (drag.kind === "resize") {
        const patch: { x?: number; y?: number; width?: number; height?: number } = {};
        if (drag.edges.left) { patch.width = Math.max(40, snapCanvasValue(drag.originWidth - dx)); patch.x = snapCanvasValue(drag.originX + drag.originWidth - patch.width); }
        if (drag.edges.right) patch.width = Math.max(40, snapCanvasValue(drag.originWidth + dx));
        if (drag.edges.top) { patch.height = Math.max(24, snapCanvasValue(drag.originHeight - dy)); patch.y = snapCanvasValue(drag.originY + drag.originHeight - patch.height); }
        if (drag.edges.bottom) patch.height = Math.max(24, snapCanvasValue(drag.originHeight + dy));
        commit(updateElementLayout(document, drag.sectionId, drag.path, patch, viewport), "Canvas element resized with 8px grid snapping");
        setSnapGuides({ x: null, y: null });
        return;
      }
      const guides = getLiveAlignmentGuides(event, drag);
      const movedRect = drag.target.getBoundingClientRect();
      const siblings = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("[data-av-path]")).filter((node) =>
        node !== drag.target && node.closest("[data-section-id]")?.getAttribute("data-section-id") === drag.sectionId
      );
      const predictedLeft = movedRect.left + dx * scale;
      const predictedTop = movedRect.top + dy * scale;
      const predictedCenterX = predictedLeft + movedRect.width / 2;
      const predictedCenterY = predictedTop + movedRect.height / 2;
      const predictedRight = predictedLeft + movedRect.width;
      const predictedBottom = predictedTop + movedRect.height;
      let bestDeltaX: number | null = null;
      let bestDeltaY: number | null = null;
      for (const sibling of siblings) {
        const other = sibling.getBoundingClientRect();
        for (const delta of [other.left - predictedLeft, other.right - predictedRight, other.left + other.width / 2 - predictedCenterX]) {
          if (Math.abs(delta) <= 8 && (bestDeltaX === null || Math.abs(delta) < Math.abs(bestDeltaX))) bestDeltaX = delta;
        }
        for (const delta of [other.top - predictedTop, other.bottom - predictedBottom, other.top + other.height / 2 - predictedCenterY]) {
          if (Math.abs(delta) <= 8 && (bestDeltaY === null || Math.abs(delta) < Math.abs(bestDeltaY))) bestDeltaY = delta;
        }
      }
      const nextX = bestDeltaX === null ? snapCanvasValue(drag.originX + dx) : drag.originX + dx + bestDeltaX / scale;
      const nextY = bestDeltaY === null ? snapCanvasValue(drag.originY + dy) : drag.originY + dy + bestDeltaY / scale;
      setSnapGuides(guides);
      commit(updateElementLayout(document, drag.sectionId, drag.path, { x: nextX, y: nextY }, viewport),
        bestDeltaX !== null || bestDeltaY !== null ? "Element aligned with nearby content" : "Element moved and snapped to 8px grid");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "That element layout could not be applied.");
      setSnapGuides({ x: null, y: null });
    }
  };

  return (
    <main className="bmw-editor">
      <header className="bmw-editor-topbar">
        <div className="bmw-editor-brand"><span>BRINGMYWEB</span><strong>{template.manifest.name}</strong></div>
        <div className="bmw-editor-actions">
          <span className={validation.valid ? "bmw-editor-valid" : "bmw-editor-invalid"}>{validation.valid ? "Document valid" : "Needs attention"}</span>
          <button type="button" onClick={undo} disabled={!history.length}>Undo</button>
          <button type="button" onClick={redo} disabled={!future.length}>Redo</button>
          {siteId ? <button type="button" onClick={saveDraft} disabled={!hasUnsavedChanges || saving || saveConflict || !validation.valid}>{saving ? "Saving…" : "Save draft"}</button> : null}
          {saveConflict ? <button type="button" onClick={() => window.location.reload()}>Reload latest</button> : null}
          {!siteId ? <button type="button" className="bmw-editor-exit" onClick={() => setNotice("This preview has no saved draft to exit to.")}>Preview only</button> : null}
        </div>
      </header>
      <nav className="bmw-editor-modebar" aria-label="Editing mode">
        {(["easy", "simple", "advanced", "professional"] as const).map((item) => {
          const readiness = template.manifest.modeReadiness[item];
          const available = readiness === "schema-backed" || item === "professional";
          return <button key={item} type="button" className={mode === item ? "active" : ""} disabled={!available} onClick={() => setMode(item)}>
            {labelFor(item)}{item === "professional" ? <small>{siteId ? "Versioned draft" : "Local preview · no save"}</small> : !available ? <small>{readiness === "planned" ? "In development" : "Limited"}</small> : null}
          </button>;
        })}
      </nav>
      <div className="bmw-editor-notice" role="status">{notice}</div>
      {siteId && recoveryState === "available" && recoveryRecord ? <section className="bmw-editor-recovery" aria-label="Recovered local draft">
        <div><strong>Unsaved local changes found</strong><p>Saved in this browser on {new Date(recoveryRecord.savedAt).toLocaleString()}. Its base revision matches the current server draft (revision {revision}).</p></div>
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
          setSelectedPath("");
          setRecoveryState("none");
          setRecoveryRecord(null);
          setNotice("Local changes restored. Review them and choose Save draft when ready.");
        }}>Restore local changes</button><button type="button" className="secondary" onClick={() => {
          try { clearDraftRecovery(window.localStorage, siteId); } catch { /* Best-effort cleanup. */ }
          setRecoveryState("none");
          setRecoveryRecord(null);
          setNotice("Local recovery snapshot discarded. The saved server draft was not changed.");
        }}>Discard recovery</button></div>
      </section> : null}
      {siteId && recoveryState === "stale" && recoveryRecord ? <section className="bmw-editor-recovery bmw-editor-recovery--stale" aria-label="Outdated local recovery">
        <div><strong>Older local recovery snapshot</strong><p>This browser snapshot is based on revision {recoveryRecord.baseRevision}, but the server draft is now revision {revision}. It has not been restored, so newer saved work cannot be overwritten accidentally.</p></div>
        <div><button type="button" className="secondary" onClick={() => {
          try { clearDraftRecovery(window.localStorage, siteId); } catch { /* Best-effort cleanup. */ }
          setRecoveryState("none");
          setRecoveryRecord(null);
          setNotice("Outdated local recovery discarded. The latest server draft remains unchanged.");
        }}>Discard outdated recovery</button></div>
      </section> : null}
      {mode === "easy" ? <nav className="bmw-editor-easy-nav" aria-label={template.manifest.id === "tpl_biostudio_v1" ? "Storefront editing areas" : "Website editing areas"}>
        {easyGroups.map((group) => <button key={group.id} type="button" className={activeEasyGroup?.id === group.id ? "active" : ""} aria-pressed={activeEasyGroup?.id === group.id} onClick={() => {
          setEasyGroupId(group.id);
          const nextSection = document.sections.find((section) => group.sectionTypes.includes(section.type));
          if (nextSection) { setSelectedSectionId(nextSection.id); setSelectedPath(""); }
        }}><strong>{group.label}</strong><small>{group.description}</small></button>)}
      </nav> : null}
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
                <button type="button" onClick={() => toggleSection(index)} disabled={Boolean(template.schema.sections.find((item) => item.type === section.type)?.required)}>{section.enabled ? "Hide" : "Show"}</button>
                {mode !== "professional" ? <button type="button" onClick={() => removeSection(index)} disabled={Boolean(template.schema.sections.find((item) => item.type === section.type)?.required)}>Remove</button> : null}
              </div>
            </li>)}
          </ol> : null}
          {mode !== "professional" ? <label className="bmw-editor-add-label" htmlFor="bmw-add-section">Add optional section</label> : null}
          {mode !== "professional" ? <select id="bmw-add-section" defaultValue="" onChange={(event) => { if (event.target.value) addSection(event.target.value); event.target.value = ""; }}>
            <option value="">Choose section…</option>
            {template.schema.sections.filter((definition) => !definition.required && (!definition.singleton || !document.sections.some((section) => section.type === definition.type))).map((definition) => <option key={definition.type} value={definition.type}>{labelFor(definition.type)}</option>)}
          </select> : null}
        </aside>
        <section className="bmw-editor-canvas-area">
          <div className="bmw-editor-canvas-toolbar">
            <span>Live preview</span>
            <div aria-label="Preview size">
              {(["desktop", "tablet", "mobile"] as const).map((item) => <button key={item} type="button" className={viewport === item ? "active" : ""} onClick={() => setViewport(item)}>{labelFor(item)}</button>)}
            </div>
            {mode === "advanced" ? <div className="bmw-editor-canvas-navigation" aria-label="Canvas element navigation">
              <button type="button" onClick={() => selectAdjacentCanvasElement("previous")} disabled={!selectedSection}>Previous element</button>
              <button type="button" onClick={() => selectAdjacentCanvasElement("next")} disabled={!selectedSection}>Next element</button>
            </div> : null}
          </div>
          <div className="bmw-editor-canvas-scroll">
            <div ref={canvasRef} className={"bmw-editor-canvas bmw-editor-canvas--" + viewport + " bmw-editor-canvas--editor-mode-" + mode} data-selected-section={selectedSection?.id ?? ""} style={{ width: viewportWidth }} tabIndex={0} role="region" aria-label="Visual editor canvas. Select an element, then use arrow keys to move it, Shift plus arrow for larger steps, or Alt plus arrow to resize." onKeyDown={handleCanvasKeyDown} onClick={selectFromCanvas} onPointerDown={beginCanvasDrag} onPointerMove={updateCanvasDragPreview} onPointerUp={finishCanvasDrag} onPointerCancel={(event) => { canvasDrag.current = null; event.currentTarget.style.cursor = ""; setSnapGuides({ x: null, y: null }); }} onPointerLeave={(event) => { if (!canvasDrag.current) event.currentTarget.style.cursor = ""; }}>
              <style>{selectedOutline + selectedElementOutline}</style>
              {mode === "advanced" && snapGuides.x !== null ? <span aria-hidden="true" className="bmw-editor-snap-guide bmw-editor-snap-guide--vertical" style={{ left: snapGuides.x }} /> : null}
              {mode === "advanced" && snapGuides.y !== null ? <span aria-hidden="true" className="bmw-editor-snap-guide bmw-editor-snap-guide--horizontal" style={{ top: snapGuides.y }} /> : null}
              <TemplatePreviewRenderer templateId={template.manifest.id} document={document} />
            </div>
          </div>
        </section>
        <aside className="bmw-editor-inspector">
          <p className="bmw-editor-kicker">{mode === "easy" ? "Guided editing" : mode === "advanced" ? "Advanced visual editing" : mode === "professional" ? "Professional operations · local preview" : "Simple editing"}</p>
          <h2>{selectedSection ? labelFor(selectedSection.type) : "Select a section"}</h2>
          {mode === "advanced" && selectedSection ? <AdvancedEditorControls key={selectedSection.id} document={document} sectionId={selectedSection.id} selectedPath={selectedPath} canvasElements={canvasElements} requiredSectionIds={template.schema.sections.filter((definition) => definition.required).map((definition) => document.sections.find((section) => section.type === definition.type)?.id).filter((id): id is string => Boolean(id))} onSelectSection={selectCanvasSection} onSelectElement={selectCanvasElement} viewport={viewport} onViewportChange={setViewport} onChange={(next, message) => commit(next, message)} onNotice={setNotice} /> : mode === "easy" && activeEasyGroup && (activeEasyGroup.id === "design" || activeEasyGroup.id === "colours") ? <EasyDesignControls templateId={template.manifest.id} document={document} panel={activeEasyGroup.id} onChange={(next, message) => commit(next, message)} /> : selectedSection ? <>
            <p className="bmw-editor-help">Choose a section on the canvas or from the section list, then edit its content here.</p>
            {fields.map(([key, schema]) => {
              const value = selectedSection.props[key];
              const path = "props." + key;
              const fieldId = "bmw-field-" + key;
              if (!isEditablePrimitive(value)) return null;
              return <label className="bmw-editor-field" key={key} htmlFor={fieldId}>
                <span>{labelFor(key)}</span>
                {schema.type === "boolean" ? <input id={fieldId} type="checkbox" checked={Boolean(value)} disabled={selectedSection.type === "enquiry_form" && ["nameRequired", "messageRequired"].includes(key)} onChange={(event) => updateField(path, event.target.checked)} /> :
                  schema.enum ? <select id={fieldId} value={String(value)} onChange={(event) => updateField(path, event.target.value)}>{schema.enum.map((option) => <option key={String(option)} value={String(option)}>{labelFor(String(option))}</option>)}</select> :
                  typeof value === "string" && (value.length > 100 || (schema.maxLength ?? 0) >= 240) ? <textarea id={fieldId} rows={4} maxLength={schema.maxLength} value={value} onChange={(event) => updateField(path, event.target.value)} /> :
                  <input id={fieldId} type={schema.type === "number" || schema.type === "integer" ? "number" : "text"} maxLength={schema.maxLength} value={String(value)} onChange={(event) => updateField(path, schema.type === "number" || schema.type === "integer" ? Number(event.target.value) : event.target.value)} />}
              </label>;
            })}

            {mode !== "professional" ? collections.map(([collectionKey, schema]) => {
              const items = selectedSection.props[collectionKey] as JsonValue[];
              const properties = schema.items?.properties ?? {};
              const editable = Object.entries(properties).filter(([key, fieldSchema]) => key !== "id" && ["string", "number", "integer", "boolean"].includes(fieldSchema.type ?? ""));
              return <section className="bmw-editor-collection" key={collectionKey}>
                <div className="bmw-editor-collection-heading"><strong>{labelFor(collectionKey)}</strong><button type="button" onClick={() => changeCollection(collectionKey, "add")} disabled={items.length >= (schema.maxItems ?? 20)}>Add item</button></div>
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
                      <button type="button" disabled={index === 0} onClick={() => changeCollection(collectionKey, "up", itemId)}>Move up</button>
                      <button type="button" disabled={index === items.length - 1} onClick={() => changeCollection(collectionKey, "down", itemId)}>Move down</button>
                      <button type="button" disabled={items.length <= (schema.minItems ?? 0)} onClick={() => changeCollection(collectionKey, "remove", itemId)}>Remove</button>
                    </div>
                    {editable.map(([fieldKey, fieldSchema]) => {
                      const value = record[fieldKey];
                      const id = "bmw-collection-" + collectionKey + "-" + itemId + "-" + fieldKey;
                      if (!isEditablePrimitive(value)) return null;
                      return <label className="bmw-editor-field" key={fieldKey} htmlFor={id}>
                        <span>{labelFor(fieldKey)}</span>
                        {fieldSchema.type === "boolean" ? <input id={id} type="checkbox" checked={Boolean(value)} onChange={(event) => updateCollectionField(collectionKey, itemId, fieldKey, event.target.checked)} /> :
                          typeof value === "string" && (value.length > 120 || /description|body|quote|answer|caption/i.test(fieldKey)) ? <textarea id={id} rows={3} value={value} onChange={(event) => updateCollectionField(collectionKey, itemId, fieldKey, event.target.value)} /> :
                          <input id={id} type={fieldSchema.type === "number" || fieldSchema.type === "integer" ? "number" : "text"} value={String(value)} onChange={(event) => updateCollectionField(collectionKey, itemId, fieldKey, fieldSchema.type === "number" || fieldSchema.type === "integer" ? Number(event.target.value) : event.target.value)} />}
                      </label>;
                    })}
                  </details>;
                })}
              </section>;
            }) : null}
            {selectedPath ? <p className="bmw-editor-selected-path">Selected canvas field: {selectedPath}</p> : null}
          </> : <p>Select a section to begin.</p>}
          {selectedSection?.type === "enquiry_form" ? <p className="bmw-editor-help">Name and message remain required fields for a usable admission enquiry. You can choose whether email and phone are shown; at least one contact method must stay enabled.</p> : null}
          <p className="bmw-editor-inspector-note">All four modes use one workspace and one validated document. Professional edits are schema-validated; saved drafts use versioned snapshots and reject stale revisions. Publishing is not enabled.</p>
        </aside>
      </div>
    </main>
  );
}
