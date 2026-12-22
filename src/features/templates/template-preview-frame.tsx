"use client";

import { useEffect, useRef, useState } from "react";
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
  const [scale, setScale] = useState(1);
  const [documentHeight, setDocumentHeight] = useState(600);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const documentRef = useRef<HTMLDivElement | null>(null);
  const width = viewport === "mobile" ? 390 : viewport === "tablet" ? 768 : 1200;

  useEffect(() => {
    if (window.matchMedia("(max-width: 760px)").matches) setViewport("mobile");
  }, []);

  useEffect(() => {
    if (compact) return undefined;
    const measure = () => {
      const availableWidth = viewportRef.current?.clientWidth ?? width;
      const contentHeight = documentRef.current?.scrollHeight ?? 600;
      setScale(Math.min(1, Math.max(0.1, availableWidth / width)));
      setDocumentHeight(Math.max(600, contentHeight));
    };
    measure();
    const observer = new ResizeObserver(measure);
    if (viewportRef.current) observer.observe(viewportRef.current);
    if (documentRef.current) observer.observe(documentRef.current);
    return () => observer.disconnect();
  }, [compact, document, templateId, width]);

  return (
    <section
      className={compact ? "customer-template-preview customer-template-preview--compact" : "customer-template-preview"}
      aria-label={compact ? "Non-interactive compact template preview" : "Responsive template preview"}
    >
      {!compact ? (
        <div className="customer-template-preview-toolbar" aria-label="Preview viewport">
          <span>Template preview</span>
          <div role="group" aria-label="Preview size">
            {(["desktop", "tablet", "mobile"] as const).map((item) => (
              <button key={item} type="button" aria-pressed={viewport === item}
                onClick={() => setViewport(item)}>{item[0].toUpperCase() + item.slice(1)}</button>
            ))}
          </div>
        </div>
      ) : null}
      <div className="customer-template-preview-viewport" ref={viewportRef}>
        {compact ? (
          <div
            className="customer-template-preview-document customer-template-preview-document--compact"
            inert
            style={{ width: "1200px", maxWidth: "none" }}
          >
            <TemplatePreviewRenderer templateId={templateId} document={document} cataloguePreview />
          </div>
        ) : (
          <div
            className="customer-template-preview-stage"
            style={{ width: width * scale, height: documentHeight * scale }}
          >
            <div
              ref={documentRef}
              className="customer-template-preview-document"
              style={{
                width: width + "px",
                maxWidth: "none",
                transform: "scale(" + scale + ")",
                transformOrigin: "top left",
              }}
            >
              <TemplatePreviewRenderer templateId={templateId} document={document} cataloguePreview />
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
