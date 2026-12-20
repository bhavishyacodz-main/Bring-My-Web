"use client";

import { useState } from "react";
import TemplatePreviewRenderer from "./template-renderers";
import type { SiteDocument } from "./template-types";

type Viewport = "desktop" | "tablet" | "mobile";

export default function TemplatePreviewFrame({
  templateId,
  document,
  compact = false,
}: {
  templateId: string;
  document: SiteDocument;
  compact?: boolean;
}) {
  const [viewport, setViewport] = useState<Viewport>("desktop");
  const width = viewport === "mobile" ? 390 : viewport === "tablet" ? 768 : 1200;

  return (
    <section className={compact ? "customer-template-preview customer-template-preview--compact" : "customer-template-preview"}
      aria-label={compact ? "Template preview image" : "Interactive responsive template preview"}>
      {!compact ? (
        <div className="customer-template-preview-toolbar" aria-label="Preview viewport">
          <span>Live template preview</span>
          <div role="group" aria-label="Preview size">
            {(["desktop", "tablet", "mobile"] as const).map((item) => (
              <button key={item} type="button" aria-pressed={viewport === item}
                onClick={() => setViewport(item)}>{item[0].toUpperCase() + item.slice(1)}</button>
            ))}
          </div>
        </div>
      ) : null}
      <div className="customer-template-preview-viewport">
        <div className={compact ? "customer-template-preview-document customer-template-preview-document--compact" : "customer-template-preview-document"}
          style={{ width: compact ? "1200px" : viewport === "desktop" ? "100%" : width + "px", maxWidth: compact ? "none" : "100%" }}>
          <TemplatePreviewRenderer templateId={templateId} document={document} cataloguePreview />
        </div>
      </div>
    </section>
  );
}
