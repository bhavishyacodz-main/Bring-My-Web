/* eslint @next/next/no-img-element: "off" -- dynamic user-upload and preview URLs require native img rendering. */
import React, { useEffect, useMemo, useState } from "react";
import { useSimpleEditorDocument } from "./useSimpleEditorDocument.js";
import SimpleEditorToolbar from "./SimpleEditorToolbar.jsx";
import { editorStatusState } from "./editor-status.mjs";
import SimpleEditorGettingStarted from "./SimpleEditorGettingStarted.jsx";
import ImportedWebsiteRenderer from "../renderer/ImportedWebsiteRenderer.jsx";
import { validateImportedTree } from "../renderer/imported-tree-runtime.js";
import "./schema-driven-editor.css";
import "../familiar-flow-editors.css";
const clone = (value) => JSON.parse(JSON.stringify(value));
function collectFields(node, fields = [], parentTag = "") {
  if (!node) return fields;
  if (node.type === "text") fields.push({ id: node.id, kind: "text", label: "Text", value: node.value });
  else {
    const attrs = node.attributes || {};
    if (node.tag === "a" && attrs.href !== undefined) fields.push({ id: node.id, kind: "href", label: "Link URL", value: attrs.href });
    if (attrs.alt !== undefined) fields.push({ id: node.id, kind: "attribute", property: "alt", label: "Image alt text", value: attrs.alt });
    if (attrs.title !== undefined) fields.push({ id: node.id, kind: "attribute", property: "title", label: "Element title", value: attrs.title });
    if (node.tag === "img" || (node.tag === "source" && parentTag === "picture")) fields.push({
      id: node.id,
      kind: "asset",
      label: "Image asset",
      value: attrs.assetId || "",
      sourceUrl: attrs.src || "",
      sourceSet: attrs.srcSet || "",
      alt: attrs.alt || "",
      filename: (() => { try { return decodeURIComponent(new URL(attrs.src || attrs.srcSet?.split(",")[0]?.trim().split(/\s+/)[0] || "", "https://site-studio-import.invalid/").pathname.split("/").filter(Boolean).pop() || ""); } catch { return ""; } })()
    });
    for (const [property, value] of Object.entries(attrs.style || {})) fields.push({ id: node.id, kind: "style", property, label: "Style · " + property, value });
    node.children?.forEach((child) => collectFields(child, fields, node.tag));
  }
  return fields;
}
function updateNode(node, id, updater) {
  if (!node) return node;
  if (node.id === id) return updater(node);
  if (node.type === "element") return { ...node, children: node.children.map((child) => updateNode(child, id, updater)) };
  return node;
}
export default function ImportedWebsiteEditor({ initialDocument, onSave, onPublish, onExit, onDirtyChange, initialAssetUrls = {}, onUploadImage }) {
  const { document, setDocument, isDirty: dirty, canUndo, canRedo, undo, redo, markSaved } = useSimpleEditorDocument(initialDocument);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [assetUrls, setAssetUrls] = useState(initialAssetUrls);
  const [uploadingId, setUploadingId] = useState("");
  const section = document.sections.find((item) => item.type === "imported_page");
  const parsed = useMemo(() => { try { const tree = JSON.parse(section.props.treeJson); validateImportedTree(tree); let pendingAssets = 0; const visit = (node, parentTag = "") => { if (node?.type === "element") { if ((node.tag === "img" || (node.tag === "source" && parentTag === "picture")) && (node.attributes?.src || node.attributes?.srcSet) && !node.attributes?.assetId) pendingAssets += 1; node.children?.forEach((child) => visit(child, node.tag)); } }; visit(tree); return { tree, pendingAssets }; } catch (reason) { return { error: reason.message }; } }, [section.props.treeJson]);
  const fields = useMemo(() => parsed.tree ? collectFields(parsed.tree) : [], [parsed.tree]);
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);
  const updateField = (field, value) => {
    setDocument((current) => {
      const next = clone(current);
      const page = next.sections.find((item) => item.type === "imported_page");
      const tree = JSON.parse(page.props.treeJson);
      page.props.treeJson = JSON.stringify(updateNode(tree, field.id, (node) => {
        if (field.kind === "text") return { ...node, value };
        if (field.kind === "href") return { ...node, attributes: { ...node.attributes, href: value } };
        if (field.kind === "attribute") return { ...node, attributes: { ...node.attributes, [field.property]: value } };
        if (field.kind === "asset") return { ...node, attributes: { ...node.attributes, assetId: value } };
        return { ...node, attributes: { ...node.attributes, style: { ...node.attributes.style, [field.property]: value } } };
      }));
      return next;
    });
  };
  const uploadAsset = async (field, event) => {
    const input = event.currentTarget, file = input.files?.[0];
    if (!file) return;
    if (typeof onUploadImage !== "function") { setError("Image upload is unavailable until this draft is created."); input.value = ""; return; }
    setUploadingId(field.id); setError("");
    try {
      const uploaded = await onUploadImage(file);
      if (!uploaded?.assetId || !uploaded?.publicUrl) throw new Error("Image upload returned an invalid asset.");
      setDocument((current) => { const next = clone(current), page = next.sections.find((item) => item.type === "imported_page"); const tree = JSON.parse(page.props.treeJson); page.props.treeJson = JSON.stringify(updateNode(tree, field.id, (node) => { const attributes = { ...node.attributes, assetId: uploaded.assetId }; delete attributes.src; delete attributes.srcSet; return { ...node, attributes }; })); return next; });
      setAssetUrls((current) => ({ ...current, [uploaded.assetId]: uploaded.publicUrl }));
    } catch (reason) { setError(reason.message || "Could not upload this image."); }
    finally { setUploadingId(""); input.value = ""; }
  };
  const save = async (publish = false) => {
    setSaving(true); setError(""); setNotice("");
    try {
      if (parsed.error) throw new Error(parsed.error);
      if (parsed.pendingAssets) throw new Error("Upload all " + parsed.pendingAssets + " imported image(s) before saving or publishing.");
      const savedResult = onSave ? await onSave(document) : null;
      markSaved(document);
      if (publish && onPublish) await onPublish(savedResult);
      else setNotice("Changes saved.");
    } catch (reason) { setError(reason.message || "Could not save this imported website."); }
    finally { setSaving(false); }
  };
  return <div className="ss-imported-editor">
    <SimpleEditorToolbar templateName="Imported Website" status={saving ? "Saving…" : uploadingId ? "Uploading image…" : error || parsed.error ? "Review the editor message" : dirty ? "Unsaved changes" : notice || "Saved"} statusState={editorStatusState({saving,uploading:uploadingId,error:error||parsed.error,dirty})} onExit={onExit} actions={<><button type="button" onClick={undo} disabled={!canUndo || saving || Boolean(uploadingId)} aria-label="Undo last change">Undo</button><button type="button" onClick={redo} disabled={!canRedo || saving || Boolean(uploadingId)} aria-label="Redo last change">Redo</button><button type="button" onClick={() => save(false)} disabled={saving || Boolean(parsed.error) || Boolean(parsed.pendingAssets) || Boolean(uploadingId)}>Save</button><button type="button" onClick={() => save(true)} disabled={saving || Boolean(parsed.error) || Boolean(parsed.pendingAssets) || Boolean(uploadingId)}>Publish</button></>}/>
    {error && <p role="alert" className="ss-schema-editor__error">{error}</p>}
    {parsed.error && <p role="alert" className="ss-schema-editor__error">{parsed.error}</p>}
    <div className="ss-schema-editor__layout">
      <aside className="ss-schema-editor__fields">
        <SimpleEditorGettingStarted imported /><h1>Edit imported page</h1><p>Every detected text node, link, image URL and safe inline style is listed below.</p>
        <label>Page title<input value={section.props.title} maxLength={180} onChange={(event) => setDocument((current) => ({ ...current, site: { ...current.site, title: event.target.value }, sections: current.sections.map((item) => item.type === "imported_page" ? { ...item, props: { ...item.props, title: event.target.value } } : item) }))}/></label>
        {parsed.pendingAssets > 0 && <p role="status">{parsed.pendingAssets} image(s) still need to be uploaded to this website.</p>}
        {fields.map((field, index) => <label key={field.id + field.kind + (field.property || "")}>{field.label} · {index + 1}{field.kind === "asset" ? <><input type="file" accept="image/jpeg,image/png,image/webp,image/avif" disabled={Boolean(uploadingId)} onChange={(event) => uploadAsset(field, event)}/>{field.filename && <small>Original file: {field.filename}</small>}{field.sourceUrl && <small>Source URL: {field.sourceUrl}</small>}{field.sourceSet && <small>Responsive sources: {field.sourceSet}</small>}{field.alt && <small>Alt text: {field.alt}</small>}{field.value && <small>Managed asset: {field.value}</small>}{uploadingId === field.id && <small>Uploading…</small>}{field.value && assetUrls[field.value] && <img className="ss-schema-editor__asset" src={assetUrls[field.value]} alt={field.alt || "Uploaded imported image"}/>}</> : <textarea rows={field.kind === "text" ? 2 : 1} value={field.value || ""} onChange={(event) => updateField(field, event.target.value)}/>}</label>)}
        <label>Page CSS<textarea rows={12} value={section.props.cssSource} onChange={(event) => setDocument((current) => ({ ...current, sections: current.sections.map((item) => item.type === "imported_page" ? { ...item, props: { ...item.props, cssSource: event.target.value } } : item) }))}/></label>
      </aside>
      <section className="ss-schema-editor__preview" aria-label="Imported website live preview"><div className="ss-schema-editor__preview-label">LIVE PREVIEW</div><ImportedWebsiteRenderer document={document} preview assetUrls={assetUrls}/></section>
    </div>
  </div>;
}
