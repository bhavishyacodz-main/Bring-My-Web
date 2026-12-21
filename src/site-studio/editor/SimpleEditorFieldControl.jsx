/* eslint @next/next/no-img-element: "off" -- dynamic user-upload and preview URLs require native img rendering. */
import React from "react";
import SimpleEditorCollectionControl from "./SimpleEditorCollectionControl.jsx";

/**
 * Shared, schema-directed field control for Simple Editing.
 * Structured values are never stringified into text inputs: they require a
 * dedicated collection/object editor instead of lossy coercion.
 */
export default function SimpleEditorFieldControl({
  field,
  value,
  id,
  selectedItemId = null,
  selectedItemFieldId = null,
  onChange,
  onUpload,
  uploading = false,
  assetUrls = {},
}) {
  const label = field.label || field.id?.replace(/_/g, " ") || "Field";
  const control = field.control || "text";
  const isPrimitive = typeof value === "string" || typeof value === "number" || value == null;
  const safeValue = value ?? "";

  if (control === "collection") {
    return <SimpleEditorCollectionControl field={field} value={value} id={id} selectedItemId={selectedItemId} selectedItemFieldId={selectedItemFieldId} onChange={onChange} onUpload={onUpload} assetUrls={assetUrls} uploading={uploading} />;
  }

  if (control === "color") return <input id={id} type="color" value={typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : "#ffffff"} onChange={(event) => onChange(event.target.value)} />;

  if (control === "toggle") {
    return <input id={id} type="checkbox" checked={Boolean(value)} onChange={(event) => onChange(event.target.checked)} />;
  }

  if (control === "image-asset") {
    return <>
      <input id={id} type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={onUpload} disabled={uploading} />
      {uploading && <small role="status">Uploading image…</small>}
      {typeof value === "string" && assetUrls[value] && <img className="ss-schema-editor__asset" src={assetUrls[value]} alt={label + " preview"} />}
    </>;
  }

  if (control === "select") {
    const options = (field.options || field.enum || []).map((option) => typeof option === "string" ? ({ label: option, value: option }) : option);
    if (!options.length) return <p className="ss-schema-editor__field-note" role="status">This field needs valid choices in its template settings before it can be edited.</p>;
    return <select id={id} value={typeof safeValue === "string" ? safeValue : ""} onChange={(event) => onChange(event.target.value)}>
      <option value="">Choose an option</option>
      {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>;
  }

  if (!isPrimitive || (control === "number" && value != null && typeof value !== "number") || ((control === "textarea" || control === "text" || control === "link") && value != null && typeof value !== "string")) {
    return <p className="ss-schema-editor__field-note" role="status">
      This is structured template content. It will be editable here once its dedicated collection or object control is configured. Your existing content is preserved.
    </p>;
  }

  const common = {
    id,
    value: safeValue,
    onChange: (event) => onChange(control === "number" ? (event.target.value === "" ? "" : Number(event.target.value)) : event.target.value),
    maxLength: field.maxLength || (control === "textarea" ? 2000 : 500)
  };
  if (control === "textarea") return <textarea {...common} rows={3} />;
  if (control === "number") return <input {...common} type="number" min={field.min} max={field.max} step={field.step || "any"} />;
  if (control === "link") return <input {...common} type="url" placeholder="https://example.com" />;
  if (control === "text" || control === "email" || control === "tel") return <input {...common} type={control} />;
  return <p className="ss-schema-editor__field-note" role="status">This editing control ({control}) is not supported yet. The original value has not been changed.</p>;
}
