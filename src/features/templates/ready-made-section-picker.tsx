"use client";

import { useMemo, useState } from "react";
import type { SiteDocument } from "./template-types";
import { applyReadyMadeSectionVariant, getReadyMadeSectionGroup } from "./section-library";
import TemplatePreviewRenderer from "./template-renderers";

interface Props {
  templateId: string;
  document: SiteDocument;
  assetUrls?: Record<string, string>;
  sectionId: string;
  onApply: (next: SiteDocument, message: string) => void;
}

export default function ReadyMadeSectionPicker({ templateId, document, assetUrls = {}, sectionId, onApply }: Props) {
  const section = document.sections.find((item) => item.id === sectionId);
  const group = section ? getReadyMadeSectionGroup(templateId, section.type) : undefined;
  const [selectedVariant, setSelectedVariant] = useState("");
  const [previewVariant, setPreviewVariant] = useState("");

  const previewDocument = useMemo(() => {
    if (!section || !group || !previewVariant || !group.variants.some((variant) => variant.id === previewVariant)) return null;
    return {
      ...document,
      sections: document.sections.map((item) => item.id === sectionId
        ? { ...item, props: { ...item.props, layoutVariant: previewVariant } }
        : item)
    };
  }, [document, group, previewVariant, section, sectionId]);

  if (!section || !group || group.variants.length < 2) return null;

  const currentVariant = typeof section.props.layoutVariant === "string" ? section.props.layoutVariant : "";
  const apply = () => {
    if (!group.variants.some((variant) => variant.id === selectedVariant)) return;
    if (selectedVariant === currentVariant) return;
    let next: SiteDocument;
    try {
      next = applyReadyMadeSectionVariant(document, templateId, sectionId, selectedVariant);
    } catch {
      return;
    }
    onApply(next, "Ready-made " + group.label.toLowerCase() + " layout applied. Undo is available.");
    setPreviewVariant("");
  };

  return (
    <section className="bmw-editor-section-library" aria-label="Ready-made section designs">
      <h3>Ready-made designs</h3>
      <p>These options belong to this template and this section. Preview a design before applying it.</p>
      <label className="bmw-editor-field">
        <span>{group.label} layout</span>
        <select value={selectedVariant} onChange={(event) => { setSelectedVariant(event.target.value); setPreviewVariant(""); }}>
          <option value="">Choose a design…</option>
          {group.variants.map((variant) => <option key={variant.id} value={variant.id}>{variant.label}</option>)}
        </select>
      </label>
      <div className="bmw-editor-section-actions">
        <button type="button" disabled={!selectedVariant || !group.variants.some((variant) => variant.id === selectedVariant)} onClick={() => setPreviewVariant(selectedVariant)}>Preview design</button>
        <button type="button" disabled={!selectedVariant || selectedVariant === currentVariant || !group.variants.some((variant) => variant.id === selectedVariant) || previewVariant !== selectedVariant} onClick={apply}>Apply design</button>
      </div>
      {previewVariant && previewDocument ? <div className="bmw-editor-section-preview" aria-label={"Preview of " + previewVariant}>
        <p><strong>Previewing:</strong> {group.variants.find((variant) => variant.id === previewVariant)?.label}</p>
        <div className="bmw-editor-section-preview-canvas">
          <TemplatePreviewRenderer templateId={templateId} document={previewDocument} assetUrls={assetUrls} />
        </div>
      </div> : null}
      <p className="bmw-editor-help">Preview does not change your website. Apply adds one validated editor change to undo history; saving remains a separate action.</p>
    </section>
  );
}
