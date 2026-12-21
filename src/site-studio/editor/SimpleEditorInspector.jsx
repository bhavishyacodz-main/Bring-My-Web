import React, { useEffect, useMemo, useState } from "react";
import SimpleEditorFieldControl from "./SimpleEditorFieldControl.jsx";

const readPath = (value, path) => path.split(".").reduce((current, key) => current?.[key], value);

export default function SimpleEditorInspector({
  manifest,
  document,
  assetUrls = {},
  uploading = "",
  onUpdateField,
  onApplyDocumentOperation,
  onMoveSection,
  previewSelection = null,
  onClearPreviewSelection,
  onToggleSection,
  onUpload
}) {
  const definitions = manifest.sections || [];
  const [selectedType, setSelectedType] = useState(() => definitions[0]?.type || "");
  const labels = useMemo(() => new Map([...(manifest.showcase?.slides || []).map((slide) => [slide.sectionType, slide.label]), ...(manifest.simpleEditing?.sections || []).map((section) => [section.sectionType, section.label])]), [manifest]);
  useEffect(() => {
    if (previewSelection?.sectionType && definitions.some((section) => section.type === previewSelection.sectionType)) {
      setSelectedType(previewSelection.sectionType);
      return;
    }
    if (!definitions.some((section) => section.type === selectedType)) {
      setSelectedType(definitions[0]?.type || "");
    }
  }, [manifest, selectedType, previewSelection?.sectionType]);

  const definition = definitions.find((section) => section.type === selectedType);
  const section = document.sections.find((item) => item.type === selectedType);
  const sectionIndex = document.sections.findIndex((item) => item.type === selectedType);
  const sectionLabel = labels.get(selectedType) || selectedType.replace(/_/g, " ");
  const visibleFields = definition ? (definition.editor || []).filter((field) => previewSelection?.sectionType !== selectedType || field.id === previewSelection.fieldId) : [];
  const selectedField = visibleFields.find((field) => field.id === previewSelection?.fieldId);

  return <div className="ss-simple-inspector">
    <div className="ss-simple-inspector__intro">
      <span className="ss-simple-inspector__eyebrow">SIMPLE EDITING</span>
      <h1>Customize your website</h1>
      <p>Choose something on your website, then make the change here. Your preview updates as you edit.</p>
    </div>
    <nav className="ss-simple-inspector__nav" aria-label="Website sections">
      <div className="ss-simple-inspector__nav-heading">
        <span className="ss-simple-inspector__eyebrow">YOUR WEBSITE</span>
        <span>{definitions.length} sections</span>
      </div>
      <div className="ss-simple-inspector__nav-items">
        {definitions.map((item) => {
          const label = labels.get(item.type) || item.type.replace(/_/g, " ");
          return <button
            key={item.type}
            type="button"
            className={item.type === selectedType ? "is-active" : ""}
            aria-current={item.type === selectedType ? "step" : undefined}
            onClick={() => { setSelectedType(item.type); onClearPreviewSelection?.(); }}
          >
            <span className="ss-simple-inspector__nav-label">{label}</span>
            {item.required === false && <span>Optional</span>}
          </button>;
        })}
      </div>
    </nav>
    {definition && section ? <section className="ss-simple-inspector__panel" aria-label={sectionLabel + " settings"}>
      <div className="ss-simple-inspector__panel-heading">
        <div className="ss-simple-inspector__panel-title">
          <span className="ss-simple-inspector__eyebrow">{previewSelection ? "SELECTED ON YOUR WEBSITE" : "SECTION SETTINGS"}</span>
          <h2>{selectedField?.label || sectionLabel}</h2>
          {selectedField && <p>Editing in {sectionLabel}</p>}
        </div>
        <div className="ss-simple-inspector__section-actions">
          {manifest.simpleEditing?.capabilities?.sectionOrdering === true && !previewSelection && <>
            <button type="button" onClick={() => onMoveSection?.(section.id, -1)} disabled={sectionIndex <= 0} aria-label={"Move " + sectionLabel + " section up"}>Move up</button>
            <button type="button" onClick={() => onMoveSection?.(section.id, 1)} disabled={sectionIndex < 0 || sectionIndex >= document.sections.length - 1} aria-label={"Move " + sectionLabel + " section down"}>Move down</button>
          </>}
          {definition.required === false && !previewSelection && <label className="ss-schema-editor__toggle">
            <input type="checkbox" checked={section.enabled !== false} onChange={(event) => onToggleSection(definition.type, event.target.checked)} />
            Show section
          </label>}
        </div>
      </div>
      {previewSelection?.sectionType === selectedType && <div className="ss-simple-inspector__preview-selection" role="status">
        <span>Selected from preview</span>
        <button type="button" onClick={onClearPreviewSelection}>Show all {sectionLabel.toLowerCase()} settings</button>
      </div>}
      <div className="ss-simple-inspector__fields">
        {visibleFields.map((field) => {
          const value = readPath(section, field.path);
          const fieldId = definition.type + "-" + field.id;
          const uploadKey = definition.type + ":" + field.path;
          const fieldUploading = uploading === uploadKey ? true : uploading.startsWith(uploadKey + ":") ? uploading.slice(uploadKey.length + 1) : false;
          return <label className="ss-simple-inspector__field" key={field.id} htmlFor={fieldId}>
            <span>{field.label || field.id.replace(/_/g, " ")}</span>
            <SimpleEditorFieldControl
              field={field}
              id={fieldId}
              value={value}
              selectedItemId={previewSelection?.sectionType === selectedType && previewSelection.fieldId === field.id ? previewSelection.itemId : null}
              selectedItemFieldId={previewSelection?.sectionType === selectedType && previewSelection.fieldId === field.id ? previewSelection.itemFieldId : null}
              assetUrls={assetUrls}
              uploading={fieldUploading}
              onChange={(nextValue) => onUpdateField(definition.type, field.path, nextValue)}
              onUpload={(event, itemId, itemFieldId) => onUpload(definition.type, field.path, event, itemId, itemFieldId)}
            />
          </label>;
        })}
      </div>
      {!visibleFields.length && <p className="ss-schema-editor__field-note">There are no editable fields for this selection yet.</p>}
    </section> : <p className="ss-schema-editor__field-note">Choose a section to edit its content.</p>}
  </div>;
}
