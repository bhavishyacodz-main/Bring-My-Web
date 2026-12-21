import React, { useEffect, useMemo, useRef, useState } from "react";
import { validateSiteDocument } from "../schema/validate-site-document.js";
import { useSimpleEditorDocument } from "./useSimpleEditorDocument.js";
import SimpleEditorToolbar from "./SimpleEditorToolbar.jsx";
import { editorStatusState } from "./editor-status.mjs";
import SimpleEditorInspector from "./SimpleEditorInspector.jsx";
import { resolveSimpleEditorPreviewSelection } from "./simple-editor-preview-selection.js";
import { updateSimpleEditorCollectionItem } from "./simple-editor-collections.js";
import { createUniversalSimpleEditingManifest } from "./simple-editor-manifest-adapter.js";
import StackModePanel from "./StackModePanel.jsx";
import "./schema-driven-editor.css";

function writePath(value, path, nextValue) {
  const parts = path.split(".");
  const update = (current, index) => {
    const key = parts[index];
    if (index === parts.length - 1) return { ...current, [key]: nextValue };
    return { ...current, [key]: update(current?.[key] || {}, index + 1) };
  };
  return update(value, 0);
}

export default function SchemaDrivenTemplateEditor({
  manifest,
  Renderer,
  templateName = "Website",
  initialDocument,
  initialAssetUrls = {},
  onUploadImage,
  onSave,
  onPublish,
  onExit,
  onDirtyChange
}) {
  const { document, setDocument, isDirty: dirty, markSaved, canUndo, canRedo, undo, redo } = useSimpleEditorDocument(initialDocument);
  const editingManifest = useMemo(() => createUniversalSimpleEditingManifest(manifest, initialDocument), [manifest, initialDocument]);
  const [assetUrls, setAssetUrls] = useState(() => ({ ...initialAssetUrls }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [uploading, setUploading] = useState("");
  const [jsonErrors, setJsonErrors] = useState({});
  const [previewSelection, setPreviewSelection] = useState(null);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [sectionsOpen, setSectionsOpen] = useState(false);
  const [stackModeOpen, setStackModeOpen] = useState(false);
  const [inspectorAnchor, setInspectorAnchor] = useState(null);
  const selectedElementRef = useRef(null);
  const issues = useMemo(() => validateSiteDocument(document, manifest), [document, manifest]);
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => {
    if (!previewSelection || !inspectorOpen) return undefined;
    const refreshAnchor = () => {
      const element = selectedElementRef.current;
      if (!element?.isConnected) return;
      const rect = element.getBoundingClientRect();
      setInspectorAnchor({ top: rect.top, right: rect.right, left: rect.left, bottom: rect.bottom });
    };
    window.addEventListener("resize", refreshAnchor);
    window.addEventListener("scroll", refreshAnchor, true);
    return () => {
      window.removeEventListener("resize", refreshAnchor);
      window.removeEventListener("scroll", refreshAnchor, true);
    };
  }, [previewSelection, inspectorOpen]);
  const inspectorPanelStyle = useMemo(() => {
    if (!inspectorAnchor || typeof window === "undefined" || window.innerWidth <= 640) return undefined;
    const panelWidth = Math.min(340, window.innerWidth - 32);
    const rightSpace = window.innerWidth - inspectorAnchor.right;
    const leftSpace = inspectorAnchor.left;
    const left = rightSpace >= panelWidth + 24
      ? inspectorAnchor.right + 16
      : leftSpace >= panelWidth + 24
        ? inspectorAnchor.left - panelWidth - 16
        : Math.max(16, window.innerWidth - panelWidth - 16);
    const top = Math.max(16, Math.min(inspectorAnchor.top, window.innerHeight - 420));
    return { top: top + "px", left: left + "px", right: "auto" };
  }, [inspectorAnchor]);

  const selectFromPreview = (event) => {
    const target = event.target.closest?.("[data-av-path]");
    if (!target) return;
    const markerPath = target.getAttribute("data-av-path") || "";
    const sectionNode = target.closest("[id^=\"sec_\"]");
    const sectionId = sectionNode?.id || "";
    const selection = resolveSimpleEditorPreviewSelection(editingManifest, document, sectionId, markerPath);
    if (selection) {
      selectedElementRef.current = target;
      const rect = target.getBoundingClientRect();
      setInspectorAnchor({ top: rect.top, right: rect.right, left: rect.left, bottom: rect.bottom });
      setPreviewSelection(selection); setInspectorOpen(true); setSectionsOpen(false);
    }
  };

  const moveSection = (sectionId, direction) => setDocument((current) => {
    if (direction !== -1 && direction !== 1) return current;
    const sections = [...current.sections];
    const index = sections.findIndex((section) => section.id === sectionId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= sections.length) return current;
    [sections[index], sections[target]] = [sections[target], sections[index]];
    return { ...current, sections };
  });
  const applyDocumentOperation = (operation) => {
    if (typeof operation !== "function") return;
    setDocument((current) => operation(current));
  };

  const update = (sectionType, path, value) => setDocument((current) => ({
    ...current,
    sections: current.sections.map((section) => section.type === sectionType
      ? { ...section, props: writePath(section.props, path.replace(/^props\./, ""), value) }
      : section)
  }));

  const save = async () => {
    setSaving(true); setError(""); setNotice("");
    try {
      await onSave(document);
      markSaved(document);
      setNotice("All changes saved.");
    } catch (reason) {
      setError(reason.message || "Could not save your changes.");
    } finally { setSaving(false); }
  };

  const publish = async () => {
    setSaving(true); setError(""); setNotice("");
    try {
      const saved = await onSave(document);
      markSaved(document);
      await onPublish(saved);
    } catch (reason) {
      setError(reason.message || "Could not publish this website.");
    } finally { setSaving(false); }
  };

  const upload = async (sectionType, path, event, itemId = null, itemFieldId = null) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    if (typeof onUploadImage !== "function") {
      setError("Image upload is not available in this workspace.");
      input.value = "";
      return;
    }
    const uploadTarget = sectionType + ":" + path + (itemId ? ":" + itemId + ":" + itemFieldId : "");
    setUploading(uploadTarget); setError("");
    try {
      const result = await onUploadImage(file);
      if (!result?.assetId || !result?.publicUrl) throw new Error("The image service returned an invalid asset.");
      if (itemId) {
        const section = document.sections.find((item) => item.type === sectionType);
        const field = editingManifest.sections.find((item) => item.type === sectionType)?.editor?.find((item) => item.path === path);
        if (!section || field?.control !== "collection") throw new Error("This collection image field is not configured correctly.");
        const collection = path.slice("props.".length).split(".").reduce((current, key) => current?.[key], section.props);
        const nextItems = updateSimpleEditorCollectionItem(collection, field.collection, itemId, itemFieldId, result.assetId);
        update(sectionType, path, nextItems);
      } else {
        update(sectionType, path, result.assetId);
      }
      setAssetUrls((current) => ({ ...current, [result.assetId]: result.publicUrl }));
    } catch (reason) {
      setError(reason.message || "Could not upload this image.");
    } finally {
      setUploading("");
      input.value = "";
    }
  };

  const inspectorProps = {
    manifest: editingManifest, document, assetUrls, uploading, onUpdateField: update,
    onApplyDocumentOperation: applyDocumentOperation, onMoveSection: moveSection,
    previewSelection,
    onClearPreviewSelection: () => { setPreviewSelection(null); setInspectorOpen(false); selectedElementRef.current = null; setInspectorAnchor(null); },
    onToggleSection: (sectionType, enabled) => setDocument((current) => ({
      ...current,
      sections: current.sections.map((item) => item.type === sectionType ? { ...item, enabled } : item)
    })),
    onUpload: upload
  };

  return <div className="ss-schema-editor ss-schema-editor--full-preview">
    <SimpleEditorToolbar
      templateName={templateName}
      status={saving ? "Saving…" : uploading ? "Uploading image…" : error ? "Review the editor message" : dirty ? "Unsaved changes" : notice || "Your changes are saved"}
      statusState={editorStatusState({saving,uploading,error,dirty})}
      onExit={onExit}
      actions={<>
        <button type="button" onClick={undo} disabled={!canUndo || saving || Boolean(uploading)} aria-label="Undo last change">Undo</button>
        <button type="button" onClick={redo} disabled={!canRedo || saving || Boolean(uploading)} aria-label="Redo last change">Redo</button>
        <button type="button" onClick={() => { setSectionsOpen(true); setInspectorOpen(false); setPreviewSelection(null); selectedElementRef.current = null; setInspectorAnchor(null); }} aria-expanded={sectionsOpen}>All sections</button>
        <button type="button" onClick={() => { setStackModeOpen(true); setSectionsOpen(false); setInspectorOpen(false); setPreviewSelection(null); selectedElementRef.current = null; setInspectorAnchor(null); }} aria-expanded={stackModeOpen}>Stack Mode</button>
        <button type="button" onClick={save} disabled={saving || Boolean(uploading) || issues.length > 0 || Object.keys(jsonErrors).length > 0}>Save changes</button>
        <button type="button" onClick={publish} disabled={saving || Boolean(uploading) || issues.length > 0 || Object.keys(jsonErrors).length > 0}>Publish</button>
      </>}
    />
    {error && <p className="ss-schema-editor__error" role="alert">{error}</p>}
    <div className="ss-schema-editor__layout ss-schema-editor__layout--canvas">
      <section className="ss-schema-editor__preview ss-schema-editor__preview--full" aria-label="Live website preview">
        <div className="ss-schema-editor__preview-label">
          <span>LIVE PREVIEW · TAP ANY CONTENT TO EDIT</span>
          <button type="button" onClick={() => { setSectionsOpen(true); setInspectorOpen(false); setPreviewSelection(null); selectedElementRef.current = null; setInspectorAnchor(null); }}>All sections</button>
        </div>
        {Renderer ? <div className="ss-schema-editor__preview-content" onClickCapture={selectFromPreview}><Renderer document={document} preview assetUrls={assetUrls}/></div> : <p>Preview renderer is unavailable for this package.</p>}
        {previewSelection && inspectorOpen && <aside className="ss-schema-editor__floating-panel" style={inspectorPanelStyle} role="dialog" aria-label="Selected element editor">
          <div className="ss-schema-editor__floating-panel-head">
            <div><span>QUICK EDIT</span><strong>Edit selected content</strong></div>
            <div className="ss-schema-editor__floating-actions">
              <button type="button" onClick={() => setInspectorOpen(false)} aria-label="Hide editing panel">Hide</button>
              <button type="button" onClick={() => { setInspectorOpen(false); setPreviewSelection(null); selectedElementRef.current = null; setInspectorAnchor(null); }} aria-label="Close editing panel">×</button>
            </div>
          </div>
          <SimpleEditorInspector {...inspectorProps} previewSelection={previewSelection} onApplyDocumentOperation={applyDocumentOperation}/>
          {issues.length > 0 && <div className="ss-schema-editor__validation" role="status"><strong>Needs attention</strong><ul>{issues.map((issue, index) => <li key={issue.path + index}>{issue.path}: {issue.message}</li>)}</ul></div>}
        </aside>}
        {previewSelection && !inspectorOpen && <button className="ss-schema-editor__reopen-panel" type="button" onClick={() => setInspectorOpen(true)}>Show edit panel</button>}
      </section>
    </div>
    {stackModeOpen && <StackModePanel manifest={manifest} document={document} setDocument={setDocument} assetUrls={assetUrls} onUploadImage={onUploadImage} onAssetUploaded={(result) => setAssetUrls(current => ({...current,[result.assetId]:result.publicUrl}))} onClose={() => setStackModeOpen(false)} />}
    {sectionsOpen && <div className="ss-schema-editor__drawer-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSectionsOpen(false); }}>
      <aside className="ss-schema-editor__sections-drawer" role="dialog" aria-modal="true" aria-label="All website sections">
        <div className="ss-schema-editor__drawer-head"><div><span>WEBSITE CONTENT</span><strong>All sections</strong></div><button type="button" onClick={() => setSectionsOpen(false)} aria-label="Close sections drawer">×</button></div>
        <SimpleEditorInspector {...inspectorProps} previewSelection={null} onClearPreviewSelection={() => setPreviewSelection(null)}/>
        {issues.length > 0 && <div className="ss-schema-editor__validation" role="status"><strong>Needs attention</strong><ul>{issues.map((issue, index) => <li key={issue.path + index}>{issue.path}: {issue.message}</li>)}</ul></div>}
      </aside>
    </div>}
  </div>;
}
