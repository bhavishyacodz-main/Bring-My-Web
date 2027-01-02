"use client";

import { Component, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import dynamic from "next/dynamic";
import { designFor } from "./instant/model";
import type { SiteDocument } from "./template-types";
import {
  TEMPLATE_PREVIEW_DEVICE_WIDTHS,
  type TemplatePreviewViewport,
} from "./template-preview-config";

const previewOptions = {
  ssr: false,
  loading: () => (
    <div className="customer-template-preview-loading" role="status">
      Preparing preview…
    </div>
  ),
};

// Fetch only the renderer needed by a visible cover or full-screen preview.
const BirthdayPreview = dynamic(() => import("./instant/birthday-page").then((m) => m.BirthdayPage), { ...previewOptions });
const InstantPreview = dynamic(() => import("./instant/page").then((m) => m.InstantPage), { ...previewOptions });
const TemplatePreviewRenderer = dynamic(() => import("./template-renderers"), { ...previewOptions });

function PreviewContent({ templateId, document }: { templateId: string; document: SiteDocument }) {
  const design = designFor(templateId);
  if (design?.slug === "birthday-surprise") return <BirthdayPreview doc={document} />;
  if (design) return <InstantPreview design={design} doc={document} assets={{}} />;
  return <TemplatePreviewRenderer templateId={templateId} document={document} cataloguePreview />;
}

class PreviewErrorBoundary extends Component<
  { children: ReactNode; onRetry: () => void },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {}
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="customer-template-preview-error" role="alert">
        <p>This preview couldn&apos;t be loaded.</p>
        <button
          type="button"
          className="secondary-button"
          onClick={() => {
            this.setState({ failed: false });
            this.props.onRetry();
          }}
        >
          Retry preview
        </button>
      </div>
    );
  }
}

export default function TemplatePreviewFrame({
  templateId,
  document,
  compact = false,
  startExpanded = false,
  editAction,
  planSummary,
}: {
  templateId: string;
  document: SiteDocument;
  compact?: boolean;
  startExpanded?: boolean;
  editAction?: ReactNode;
  planSummary?: string;
}) {
  const [expanded, expand] = useState(startExpanded && !compact);
  useEffect(()=>{
    if(!expanded)return;
    const body=window.document.body;
    const previous=body.style.overflow;
    const previouslyFocused = window.document.activeElement instanceof HTMLElement ? window.document.activeElement : null;
    const escape=(e:KeyboardEvent)=>{if(e.key==="Escape" && !window.document.querySelector("dialog[open]:modal"))expand(false)};
    body.style.overflow="hidden";
    const frame = expandedFrame.current;
    const suspended: HTMLElement[] = [];
    for (let node = frame; node && node !== body; node = node.parentElement) {
      for (const sibling of Array.from(node.parentElement?.children ?? [])) {
        if (sibling !== node && sibling instanceof HTMLElement && !sibling.inert &&
            !sibling.matches("script, style, link, next-route-announcer")) {
          sibling.inert = true;
          suspended.push(sibling);
        }
      }
    }
    frame?.querySelector("button")?.focus({ preventScroll: true });
    window.addEventListener("keydown",escape);
    return () => {
      suspended.forEach((element) => { element.inert = false; });
      body.style.overflow = previous;
      window.removeEventListener("keydown", escape);
      if (previouslyFocused && previouslyFocused !== body) previouslyFocused.focus({ preventScroll: true });
    };
  },[expanded]);
  const [mode, setMode] = useState<TemplatePreviewViewport | "auto">("auto");
  const [available, setAvailable] = useState(0);
  const [retryKey, setRetryKey] = useState(0);
  const [visible, setVisible] = useState(!compact);
  const viewport = useRef<HTMLDivElement>(null);
  const expandedFrame = useRef<HTMLElement>(null);

  useEffect(() => {
    const target = viewport.current;
    if (!target || !compact) return;
    if (typeof IntersectionObserver === "undefined") {
      const timer = setTimeout(() => setVisible(true), 0);
      return () => clearTimeout(timer);
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "160px" },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [compact]);

  useEffect(() => {
    const target = viewport.current;
    if (!target || compact || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) =>
      setAvailable(entry.contentRect.width),
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [compact]);

  const width = mode === "auto" ? 0 : TEMPLATE_PREVIEW_DEVICE_WIDTHS[mode];
  const zoom = width && available ? Math.min(1, available / width) : 1;
  return (
    <section
      ref={expandedFrame}
      tabIndex={expanded ? -1 : undefined}
      className={
        compact
          ? "customer-template-preview customer-template-preview--compact"
          : expanded?"customer-template-preview bm-expanded":"customer-template-preview"
      }
      aria-label={compact ? "Template cover" : "Interactive website preview"}
      role={expanded ? "dialog" : undefined}
      aria-modal={expanded ? true : undefined}
    >
      {!compact && (
        <div className="customer-template-preview-toolbar">
          <button type="button" aria-pressed={expanded} onClick={()=>expand(v=>!v)}>{expanded ? "← View details" : "Full screen"}</button>
          {expanded && <strong className="bm-preview-name">{document.site.title}</strong>}
          <div role="group" aria-label="Preview device">
            {(["auto", "desktop", "tablet", "mobile"] as const).map((item) => (
              <button
                key={item}
                type="button"
                aria-pressed={item === mode}
                onClick={() => setMode(item)}
              >
                {item[0].toUpperCase() + item.slice(1)}
              </button>
            ))}
          </div>
        </div>
      )}
      {expanded && (editAction || planSummary) && (
        <div className="bm-preview-offer">
          <div>
            <strong>{planSummary ?? "Preview this design"}</strong>
            <small>Preview only. Forms won’t send responses.</small>
          </div>
          {editAction}
        </div>
      )}
      <div className="customer-template-preview-viewport" ref={viewport}>
        <div
          className={
            "customer-template-preview-document" +
            (compact ? " customer-template-preview-document--compact" : "")
          }
          inert={compact}
          aria-hidden={compact || undefined}
          style={
            compact
              ? { width: "200%", maxWidth: "none", transform: "scale(.5)" }
              : { width: width || "100%", maxWidth: "none", zoom }
          }
        >
          {visible ? (
            <PreviewErrorBoundary onRetry={() => setRetryKey((k) => k + 1)}>
              <PreviewContent key={retryKey} templateId={templateId} document={document} />
            </PreviewErrorBoundary>
          ) : (
            <div
              className="customer-template-preview-skeleton"
              style={{ minHeight: 600 }}
            />
          )}
        </div>
      </div>
    </section>
  );
}
