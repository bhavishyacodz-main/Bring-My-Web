"use client";

import { Component, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { ErrorInfo, ReactNode } from "react";
import dynamic from "next/dynamic";
import type { SiteDocument } from "./template-types";

const TemplatePreviewRenderer = dynamic(() => import("./template-renderers"), {
  ssr: false,
  loading: () => <div className="customer-template-preview-loading" role="status">Preparing preview…</div>,
});
type Viewport = "desktop" | "tablet" | "mobile";
const MOBILE_VIEWPORT_QUERY = "(max-width: 760px)";
const DEVICE_WIDTHS: Record<Viewport, number> = { desktop: 1200, tablet: 768, mobile: 390 };

function subscribeToMobileViewport(onChange: () => void) {
  if (typeof window.matchMedia !== "function") return () => undefined;
  const media = window.matchMedia(MOBILE_VIEWPORT_QUERY);
  media.addEventListener?.("change", onChange);
  return () => media.removeEventListener?.("change", onChange);
}
function getMobileViewportSnapshot() {
  return typeof window.matchMedia === "function" && window.matchMedia(MOBILE_VIEWPORT_QUERY).matches;
}
function getServerMobileViewportSnapshot() { return false; }

class PreviewErrorBoundary extends Component<{ children: ReactNode; onRetry: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(_error: Error, _info: ErrorInfo) {}
  render() {
    if (!this.state.failed) return this.props.children;
    return <div className="customer-template-preview-error" role="alert">
      <p>This preview couldn't be loaded.</p>
      <button type="button" className="secondary-button" onClick={() => {
        this.setState({ failed: false });
        this.props.onRetry();
      }}>Retry preview</button>
    </div>;
  }
}

export default function TemplatePreviewFrame({ templateId, document, compact = false }: {
  templateId: string; document: SiteDocument; compact?: boolean;
}) {
  const isMobileViewport = useSyncExternalStore(subscribeToMobileViewport, getMobileViewportSnapshot, getServerMobileViewportSnapshot);
  const [selectedViewport, setSelectedViewport] = useState<Viewport | null>(null);
  const viewport = selectedViewport ?? (isMobileViewport ? "mobile" : "desktop");
  const [scale, setScale] = useState(1);
  const [documentHeight, setDocumentHeight] = useState(600);
  const [zoomMode, setZoomMode] = useState<"fit" | "actual">("fit");
  const [retryKey, setRetryKey] = useState(0);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const documentRef = useRef<HTMLDivElement | null>(null);
  const width = DEVICE_WIDTHS[viewport];
  const [compactPreviewVisible, setCompactPreviewVisible] = useState(!compact);

  useEffect(() => {
    if (!compact || compactPreviewVisible) return undefined;
    const target = viewportRef.current;
    if (!target) return undefined;
    if (typeof IntersectionObserver === "undefined") {
      const timer = window.setTimeout(() => setCompactPreviewVisible(true), 0);
      return () => window.clearTimeout(timer);
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setCompactPreviewVisible(true);
        observer.disconnect();
      }
    }, { rootMargin: "160px 0px" });
    observer.observe(target);
    return () => observer.disconnect();
  }, [compact, compactPreviewVisible]);

  useEffect(() => {
    if (compact) return undefined;
    const measure = () => {
      const availableWidth = viewportRef.current?.clientWidth ?? width;
      const contentHeight = documentRef.current?.scrollHeight ?? 600;
      setScale(zoomMode === "actual" ? 1 : Math.min(1, Math.max(0.1, availableWidth / width)));
      setDocumentHeight(Math.max(600, contentHeight));
    };
    measure();
    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(measure);
      if (viewportRef.current) observer.observe(viewportRef.current);
      if (documentRef.current) observer.observe(documentRef.current);
      return () => observer.disconnect();
    }
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [compact, document, templateId, width, zoomMode]);

  async function openFullscreen() {
    const target = viewportRef.current;
    if (!target || typeof target.requestFullscreen !== "function") return;
    try { await target.requestFullscreen(); } catch { /* Browser may deny fullscreen. */ }
  }

  return (
    <section className={compact ? "customer-template-preview customer-template-preview--compact" : "customer-template-preview"}
      aria-label={compact ? "Non-interactive compact template preview" : "Responsive template preview"}>
      {!compact ? <div className="customer-template-preview-toolbar" aria-label="Preview controls">
        <span>Preview</span>
        <div role="group" aria-label="Preview device">
          <button type="button" aria-pressed={selectedViewport === null} onClick={() => setSelectedViewport(null)}>Auto</button>
          {(["desktop", "tablet", "mobile"] as const).map((item) => <button key={item} type="button"
            aria-pressed={viewport === item && selectedViewport !== null} onClick={() => setSelectedViewport(item)}>
            <span aria-hidden="true">{item === "desktop" ? "▣" : item === "tablet" ? "▤" : "▯"}</span> {item[0].toUpperCase() + item.slice(1)}
          </button>)}
        </div>
        <div role="group" aria-label="Preview zoom">
          <button type="button" aria-pressed={zoomMode === "fit"} onClick={() => setZoomMode("fit")}>Fit to screen</button>
          <button type="button" aria-pressed={zoomMode === "actual"} onClick={() => setZoomMode("actual")}>Actual size</button>
          <button type="button" onClick={() => { setSelectedViewport(null); setZoomMode("fit"); }}>Reset view</button>
          <button type="button" onClick={openFullscreen}>Open full preview</button>
        </div>
      </div> : null}
      <div className="customer-template-preview-viewport" ref={viewportRef}>
        {compact ? (compactPreviewVisible
          ? <div className="customer-template-preview-document customer-template-preview-document--compact" inert aria-hidden="true"
              style={{ width: "1200px", maxWidth: "none" }}>
              <PreviewErrorBoundary onRetry={() => setRetryKey((value) => value + 1)}>
                <TemplatePreviewRenderer key={retryKey} templateId={templateId} document={document} cataloguePreview />
              </PreviewErrorBoundary>
            </div>
          : <div className="customer-template-preview-document customer-template-preview-document--compact customer-template-preview-skeleton"
              aria-hidden="true" style={{ width: "1200px", maxWidth: "none", minHeight: "600px" }} />)
          : <div className="customer-template-preview-stage" style={{ width: width * scale, height: documentHeight * scale }}>
              <div ref={documentRef} className="customer-template-preview-document" inert
                style={{ width: width + "px", maxWidth: "none", transform: "scale(" + scale + ")", transformOrigin: "top left" }}>
                <PreviewErrorBoundary onRetry={() => setRetryKey((value) => value + 1)}>
                  <TemplatePreviewRenderer key={retryKey} templateId={templateId} document={document} cataloguePreview />
                </PreviewErrorBoundary>
              </div>
            </div>}
      </div>
    </section>
  );
}
