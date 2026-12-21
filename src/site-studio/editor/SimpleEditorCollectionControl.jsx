/* eslint @next/next/no-img-element: "off" -- dynamic user-upload and preview URLs require native img rendering. */
import React, { useEffect, useState } from "react";
import {
  addSimpleEditorCollectionItem,
  moveSimpleEditorCollectionItem,
  removeSimpleEditorCollectionItem,
  updateSimpleEditorCollectionItem,
  validateSimpleEditorCollectionDefinition,
  validateSimpleEditorCollectionItems
} from "./simple-editor-collections.js";

function CollectionItemField({ field, value, id, onChange, onUpload, assetUrls = {}, uploading = false }) {
  const control = field.control || "text";
  if (control === "image-asset") {
    return <>
      <input id={id} type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={onUpload} disabled={uploading} />
      {uploading && <small role="status">Uploading image…</small>}
      {typeof value === "string" && assetUrls[value] && <img className="ss-schema-editor__asset" src={assetUrls[value]} alt={field.label || "Collection image preview"} />}
    </>;
  }
  if (control === "color") return <input id={id} type="color" value={typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : "#ffffff"} onChange={(event) => onChange(event.target.value)} />;
  if (control === "toggle") {
    return <input id={id} type="checkbox" checked={Boolean(value)} onChange={(event) => onChange(event.target.checked)} />;
  }
  if (control === "select") {
    const options = (field.options || field.enum || []).map((option) => typeof option === "string"
      ? { label: option, value: option }
      : option);
    return <select id={id} value={value ?? ""} onChange={(event) => onChange(event.target.value)}>
      <option value="">Choose an option</option>
      {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>;
  }
  const common = {
    id,
    value: value ?? (control === "number" ? "" : ""),
    onChange: (event) => onChange(control === "number"
      ? (event.target.value === "" ? "" : Number(event.target.value))
      : event.target.value),
    maxLength: field.maxLength || (control === "textarea" ? 2000 : 500)
  };
  if (control === "textarea") return <textarea {...common} rows={3} />;
  if (control === "number") return <input {...common} type="number" min={field.min} max={field.max} step={field.step || "any"} />;
  if (control === "link") return <input {...common} type="url" placeholder="https://example.com" />;
  return <input {...common} type="text" />;
}

export default function SimpleEditorCollectionControl({ field, value, id, selectedItemId = null, selectedItemFieldId = null, onChange, onUpload, assetUrls = {}, uploading = false }) {
  const definition = field.collection;
  const [error, setError] = useState("");
  const selectedControlId = selectedItemId && selectedItemFieldId ? id + "-" + selectedItemId + "-" + selectedItemFieldId : null;
  useEffect(() => {
    if (!selectedControlId) return;
    const control = document.getElementById(selectedControlId);
    if (!control) return;
    control.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
    control.focus?.({ preventScroll: true });
  }, [selectedControlId]);
  const configurationError = validateSimpleEditorCollectionDefinition(definition);
  if (configurationError) {
    return <p className="ss-schema-editor__field-note" role="status">{configurationError} Existing content has not been changed.</p>;
  }
  const itemsError = validateSimpleEditorCollectionItems(value, definition);
  if (itemsError) {
    return <p className="ss-schema-editor__field-note" role="status">{itemsError} Existing content has not been changed.</p>;
  }

  const idKey = definition.idKey || "id";
  const maxItems = definition.maxItems ?? 20;
  const minItems = definition.minItems ?? 0;
  const commit = (operation) => {
    try {
      onChange(operation());
      setError("");
    } catch (reason) {
      setError(reason.message || "This collection could not be updated.");
    }
  };

  return <div className="ss-simple-collection" aria-label={field.label || "Collection"}>
    <div className="ss-simple-collection__summary">
      <span>{value.length} of {maxItems} items</span>
      <button type="button" onClick={() => commit(() => addSimpleEditorCollectionItem(value, definition))} disabled={value.length >= maxItems}>
        Add {definition.itemLabel || "item"}
      </button>
    </div>
    {value.length === 0 && <p className="ss-schema-editor__field-note">No items yet. Add your first {String(definition.itemLabel || "item").toLowerCase()}.</p>}
    {value.map((item, index) => {
      const itemId = item?.[idKey];
      const itemTitleField = definition.titleField && definition.itemFields.find((candidate) => candidate.id === definition.titleField);
      const itemTitle = itemTitleField ? (itemTitleField.path || itemTitleField.id).split(".").reduce((current, key) => current?.[key], item) : null;
      const title = typeof itemTitle === "string" && itemTitle.trim()
        ? itemTitle
        : (definition.itemLabel || "Item") + " " + (index + 1);
      return <fieldset className={"ss-simple-collection__item" + (selectedItemId === itemId ? " is-selected-from-preview" : "")} data-item-id={itemId} key={itemId || index}>
        <legend>{title}</legend>
        <div className="ss-simple-collection__item-actions">
          <button type="button" onClick={() => commit(() => moveSimpleEditorCollectionItem(value, definition, itemId, -1))} disabled={index === 0} aria-label={"Move " + title + " up"}>Move up</button>
          <button type="button" onClick={() => commit(() => moveSimpleEditorCollectionItem(value, definition, itemId, 1))} disabled={index === value.length - 1} aria-label={"Move " + title + " down"}>Move down</button>
          <button type="button" onClick={() => commit(() => removeSimpleEditorCollectionItem(value, definition, itemId))} disabled={value.length <= minItems} aria-label={"Remove " + title}>Remove</button>
        </div>
        {definition.itemFields.map((itemField) => {
          const path = itemField.path || itemField.id;
          const controlId = id + "-" + String(itemId || index) + "-" + itemField.id;
          const currentValue = path.split(".").reduce((current, key) => current?.[key], item);
          return <label className={"ss-simple-collection__field" + (selectedItemId === itemId && selectedItemFieldId === itemField.id ? " is-selected-from-preview" : "")} key={itemField.id} htmlFor={controlId}>
            <span>{itemField.label || itemField.id.replace(/_/g, " ")}</span>
            <CollectionItemField
              field={itemField}
              id={controlId}
              value={currentValue}
              onChange={(nextValue) => commit(() => updateSimpleEditorCollectionItem(value, definition, itemId, itemField.id, nextValue))}
              onUpload={(event) => onUpload?.(event, itemId, itemField.id)}
              assetUrls={assetUrls}
              uploading={uploading === itemId + ":" + itemField.id}
            />
          </label>;
        })}
      </fieldset>;
    })}
    {error && <p className="ss-schema-editor__error" role="alert">{error}</p>}
  </div>;
}
