import React, { useState } from "react";
import { validateUniversalFormLibraryDefinition } from "./universal-form-library.js";

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

export default function UniversalFormAdvancedSettings({ section, onChange }) {
  const rawFormConfig = section?.props?.formConfig;
  let form = null;
  try { form = typeof rawFormConfig === "string" ? JSON.parse(rawFormConfig) : rawFormConfig; } catch { form = null; }
  const [pendingFieldId, setPendingFieldId] = useState("");
  const [editError, setEditError] = useState("");
  const [expandedFieldId, setExpandedFieldId] = useState("");
  const [pendingOptionLabels, setPendingOptionLabels] = useState({});
  let validForm = false;
  try { validForm = validateUniversalFormLibraryDefinition(form); } catch { validForm = false; }
  if (!validForm || typeof onChange !== "function") return <p role="alert">This form configuration cannot be edited. Choose a compatible form to continue.</p>;
  const activeIds = new Set(form.fields.map(field => field.fieldId));
  const available = form.approvedFieldPool.filter(field => !activeIds.has(field.fieldId));
  const locked = new Set(form.editingPolicy.lockedFieldIds || []);
  const protectedFields = new Set([...locked, ...(form.editingPolicy.conditionalContactRequirement?.atLeastOneOf || [])]);

  const update = mutate => {
    const next = clone(form);
    mutate(next);
    try {
      validateUniversalFormLibraryDefinition(next);
      onChange(next);
      setEditError("");
      return true;
    } catch (error) {
      setEditError(error instanceof Error ? error.message.replace(/^Invalid Universal Form definition: /, "") : "This change is not valid.");
      return false;
    }
  };

  const addField = () => {
    const field = available.find(item => item.fieldId === pendingFieldId);
    if (!field || !form.editingPolicy.allowAddFromPool || form.fields.length >= 12) return;
    const added = update(next => {
      const copy = clone(field);
      copy.display.order = Math.max(0, ...next.fields.map(item => item.display.order)) + 1;
      next.fields.push(copy);
    });
    if (added) { setPendingFieldId(""); setExpandedFieldId(field.fieldId); }
  };

  const moveField = (fieldId, offset) => update(next => {
    next.fields.sort((a,b) => a.display.order - b.display.order);
    const index = next.fields.findIndex(field => field.fieldId === fieldId);
    const target = index + offset;
    if (index < 0 || target < 0 || target >= next.fields.length) return;
    [next.fields[index], next.fields[target]] = [next.fields[target], next.fields[index]];
    next.fields.forEach((field, position) => { field.display.order = position + 1; });
  });

  const removeField = fieldId => update(next => {
    if (!next.editingPolicy.allowRemoveFields || next.fields.length <= next.editingPolicy.minimumActiveFields || protectedFields.has(fieldId) || !next.fields.find(field => field.fieldId === fieldId)?.editing.canRemove) return;
    next.fields = next.fields.filter(field => field.fieldId !== fieldId);
    next.fields.forEach((field, position) => { field.display.order = position + 1; });
  });

  const updateField = (fieldId, mutate) => update(next => {
    const field = next.fields.find(item => item.fieldId === fieldId);
    if (field) mutate(field);
  });
  const addOption = fieldId => {
    const label = String(pendingOptionLabels[fieldId] || "").trim();
    if (!label) return;
    const field = form.fields.find(item => item.fieldId === fieldId);
    if (!field || !field.editing.canEditOptions || (field.options || []).length >= 15) return;
    const base = label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 48) || "option";
    let value = base;
    let suffix = 2;
    while (field.options.some(option => option.value === value)) value = base + "_" + suffix++;
    if (updateField(fieldId, item => { item.options.push({ value, label }); })) setPendingOptionLabels(current => ({ ...current, [fieldId]: "" }));
  };

  const removeOption = (fieldId, optionValue) => updateField(fieldId, item => {
    if ((item.options || []).length > 2) item.options = item.options.filter(option => option.value !== optionValue);
  });

  return <section className="ss-form-advanced-settings" aria-label="Advanced form customization">
    <header><span>FORM CONTENT</span><strong>Customize your fields</strong><small>{form.fields.length} of 12 fields · tap a field to edit its settings.</small></header>
    {editError && <p className="ss-form-edit-error" role="alert">{editError} Your previous valid settings are preserved.</p>}
    {form.editingPolicy.allowTitleEdit ? <label>Form title<input maxLength={80} value={form.title} onChange={event => update(next => { next.title = event.target.value; })} /></label> : null}
    {form.editingPolicy.allowDescriptionEdit ? <label>Description<textarea maxLength={300} rows={2} value={form.description} onChange={event => update(next => { next.description = event.target.value; })} /></label> : null}
    {form.editingPolicy.allowSubmitLabelEdit ? <label>Submit button<input maxLength={40} value={form.submitButtonLabel} onChange={event => update(next => { next.submitButtonLabel = event.target.value; })} /></label> : null}
    <div className="ss-form-advanced-settings__fields">
      {form.fields.slice().sort((a,b) => a.display.order - b.display.order).map((field,index) => <article key={field.fieldId}>
        <div className="ss-form-advanced-settings__field-head">
          <button type="button" className="ss-form-field-toggle" aria-expanded={expandedFieldId === field.fieldId} onClick={() => setExpandedFieldId(current => current === field.fieldId ? "" : field.fieldId)}>{field.label} {expandedFieldId === field.fieldId ? "−" : "+"}</button><small>{field.type.replace(/_/g," ")}{protectedFields.has(field.fieldId) ? " · protected field" : field.required ? " · required" : " · optional"}</small>
          <div>
            {form.editingPolicy.allowFieldReorder ? <button type="button" disabled={index===0} onClick={() => moveField(field.fieldId,-1)} aria-label={"Move "+field.label+" up"}>↑</button> : null}
            {form.editingPolicy.allowFieldReorder ? <button type="button" disabled={index===form.fields.length-1} onClick={() => moveField(field.fieldId,1)} aria-label={"Move "+field.label+" down"}>↓</button> : null}
            {form.editingPolicy.allowRemoveFields && field.editing.canRemove && !protectedFields.has(field.fieldId) ? <button type="button" disabled={form.fields.length<=form.editingPolicy.minimumActiveFields} onClick={() => removeField(field.fieldId)} aria-label={"Remove "+field.label}>Remove</button> : null}
          </div>
        </div>
        {expandedFieldId === field.fieldId && <>
        {field.editing.canEditLabel ? <label>Label<input maxLength={80} value={field.label} onChange={event => updateField(field.fieldId,item => { item.label = event.target.value; })} /></label> : null}
        {field.editing.canEditPlaceholder && field.type!=="rating" ? <label>Placeholder<input maxLength={120} value={field.placeholder || ""} onChange={event => updateField(field.fieldId,item => { item.placeholder = event.target.value; })} /></label> : null}
        {field.editing.canToggleRequired ? <label className="ss-form-advanced-settings__required"><input type="checkbox" checked={field.required} onChange={event => updateField(field.fieldId,item => { item.required = event.target.checked; })} /> Required field</label> : null}
        {field.editing.canEditOptions && Array.isArray(field.options) ? <div className="ss-form-advanced-settings__options">
          <small>Options · {field.options.length} of 15</small>
          {field.options.map(option => <div className="ss-form-advanced-settings__option" key={option.value}>
            <label><span>{option.value}</span><input maxLength={80} value={option.label} onChange={event => updateField(field.fieldId,item => { const target=item.options.find(entry=>entry.value===option.value); if(target) target.label=event.target.value; })} /></label>
            <button type="button" disabled={field.options.length<=2} onClick={() => removeOption(field.fieldId,option.value)} aria-label={"Remove option "+option.label}>×</button>
          </div>)}
          <div className="ss-form-advanced-settings__add-option"><input maxLength={80} placeholder="New option label" value={pendingOptionLabels[field.fieldId] || ""} onChange={event => setPendingOptionLabels(current => ({ ...current, [field.fieldId]: event.target.value }))} /><button type="button" disabled={!String(pendingOptionLabels[field.fieldId] || "").trim() || field.options.length>=15} onClick={() => addOption(field.fieldId)}>Add option</button></div>
        </div> : null}
        </>}
      </article>)}
    </div>
    {form.editingPolicy.allowAddFromPool && available.length && form.fields.length < 12 ? <div className="ss-form-advanced-settings__add">
      <select value={pendingFieldId} onChange={event => setPendingFieldId(event.target.value)} aria-label="Choose an approved field to add">
        <option value="">Add an approved field…</option>
        {available.map(field => <option key={field.fieldId} value={field.fieldId}>{field.label} · {field.type}</option>)}
      </select>
      <button type="button" disabled={!pendingFieldId} onClick={addField}>Add field</button>
    </div> : null}
  </section>;
}
