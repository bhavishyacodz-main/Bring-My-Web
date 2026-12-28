"use client";

import { Component, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import type { SiteDocument } from "./template-types";
import { TEMPLATE_PREVIEW_AUTO_MOBILE_BREAKPOINT, TEMPLATE_PREVIEW_DEVICE_WIDTHS, type TemplatePreviewViewport } from "./template-preview-config";

const TemplatePreviewRenderer = dynamic(() => import("./template-renderers"), {
  ssr: false,
  loading: () => <div className="customer-template-preview-loading" role="status">Preparing preview…</div>,
});
const MOBILE_VIEWPORT_QUERY = "(max-width: " + TEMPLATE_PREVIEW_AUTO_MOBILE_BREAKPOINT + "px)";
const PREVIEW_SRC_DOC = "<!doctype html><html><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"></head><body><div id=\"bmw-template-preview-root\"></div></body></html>";

function subscribeToMobileViewport(onChange: () => void) {
  if (typeof window.matchMedia !== "function") return () => undefined;
  const media = window.matchMedia(MOBILE_VIEWPORT_QUERY);
  if (typeof media.addEventListener === "function") {
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }
  media.addListener(onChange);
  return () => media.removeListener(onChange);
}
function getMobileViewportSnapshot() {
  return typeof window.matchMedia === "function" && window.matchMedia(MOBILE_VIEWPORT_QUERY).matches;
}
function getServerMobileViewportSnapshot() { return false; }

class PreviewErrorBoundary extends Component<{ children: ReactNode; onRetry: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() {}
  render() {
    if (!this.state.failed) return this.props.children;
    return <div className="customer-template-preview-error" role="alert">
      <p>This preview couldn&apos;t be loaded.</p>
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
  const [selectedViewport, setSelectedViewport] = useState<TemplatePreviewViewport | null>(null);
  const viewport = selectedViewport ?? (isMobileViewport ? "mobile" : "desktop");
  const [scale, setScale] = useState(1);
  const [documentHeight, setDocumentHeight] = useState(720);
  const [zoomMode, setZoomMode] = useState<"fit" | "actual">("fit");
  const [retryKey, setRetryKey] = useState(0);
  const [frameRoot, setFrameRoot] = useState<HTMLElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const width = TEMPLATE_PREVIEW_DEVICE_WIDTHS[viewport];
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

  const handleFrameLoad = useCallback(() => {
    const frameDocument = frameRef.current?.contentDocument;
    if (!frameDocument) return;
    const root = frameDocument.getElementById("bmw-template-preview-root");
    if (!root) return;
    frameDocument.documentElement.style.background = "#fff";
    frameDocument.body.style.margin = "0";
    frameDocument.body.style.background = "#fff";
    frameDocument.body.style.color = "#0f172a";
    root.style.width = "100%";
    root.style.minHeight = "100vh";
    root.style.background = "#fff";
    root.style.color = "#0f172a";
    setFrameRoot(root);
  }, []);

  // A server-rendered srcDoc can finish before hydration attaches onLoad.
  // Also bind the existing document when React first attaches the iframe.
  const attachFrame = useCallback((frame: HTMLIFrameElement | null) => {
    frameRef.current = frame;
    if (frame) handleFrameLoad();
  }, [handleFrameLoad]);

  useEffect(() => {
    if (!frameRoot) return undefined;
    const frameHead = frameRoot.ownerDocument.head;
    const syncStyles = () => {
      const sourceNodes = Array.from(window.document.head.querySelectorAll('link[rel="stylesheet"],style'));
      const activeKeys = new Set<string>();
      sourceNodes.forEach((source, index) => {
        const key = String(index);
        activeKeys.add(key);
        const signature = source.outerHTML;
        const existing = frameHead.querySelector<HTMLElement>('[data-bmw-preview-style="' + key + '"]');
        if (existing?.dataset.bmwPreviewSignature === signature) return;
        existing?.remove();
        const clone = source.cloneNode(true) as HTMLElement;
        clone.dataset.bmwPreviewStyle = key;
        clone.dataset.bmwPreviewSignature = signature;
        frameHead.append(clone);
      });
      frameHead.querySelectorAll<HTMLElement>("[data-bmw-preview-style]").forEach((node) => {
        if (!activeKeys.has(node.dataset.bmwPreviewStyle ?? "")) node.remove();
      });
    };
    syncStyles();
    if (typeof MutationObserver === "undefined") return undefined;
    const observer = new MutationObserver(syncStyles);
    observer.observe(window.document.head, { childList: true, subtree: true, attributes: true, characterData: true });
    return () => observer.disconnect();
  }, [frameRoot]);

  useEffect(() => {
    if (compact) return undefined;
    const measure = () => {
      const availableWidth = viewportRef.current?.clientWidth ?? width;
      const contentHeight = frameRoot
        ? Math.max(frameRoot.scrollHeight, frameRoot.ownerDocument.documentElement.scrollHeight)
        : documentHeight;
      setScale(zoomMode === "actual" ? 1 : Math.min(1, Math.max(0.1, availableWidth / width)));
      setDocumentHeight(Math.max(600, Math.ceil(contentHeight)));
    };
    measure();
    if (frameRoot && typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(measure);
      observer.observe(frameRoot);
      if (frameRoot.firstElementChild) observer.observe(frameRoot.firstElementChild);
      return () => observer.disconnect();
    }
    if (frameRoot && typeof MutationObserver !== "undefined") {
      const observer = new MutationObserver(measure);
      observer.observe(frameRoot, { childList: true, subtree: true, attributes: true, characterData: true });
      window.addEventListener("resize", measure);
      return () => {
        observer.disconnect();
        window.removeEventListener("resize", measure);
      };
    }
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [compact, document, documentHeight, frameRoot, templateId, width, zoomMode, retryKey]);

  async function openFullscreen() {
    const target = viewportRef.current;
    if (!target || typeof target.requestFullscreen !== "function") return;
    try { await target.requestFullscreen(); } catch { /* Browser may deny fullscreen. */ }
  }

  const portal = !compact && frameRoot ? createPortal(
    <PreviewErrorBoundary onRetry={() => setRetryKey((value) => value + 1)}>
      <TemplatePreviewRenderer key={retryKey} templateId={templateId} document={document} cataloguePreview />
    </PreviewErrorBoundary>,
    frameRoot,
  ) : null;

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
              <iframe ref={attachFrame} title={"Preview of " + templateId} srcDoc={PREVIEW_SRC_DOC}
                sandbox="allow-same-origin" onLoad={handleFrameLoad} tabIndex={-1} inert
                className="customer-template-preview-frame"
                style={{ position: "absolute", inset: "0 auto auto 0", display: "block", width: width + "px", height: documentHeight + "px", border: 0, background: "#fff", transform: "scale(" + scale + ")", transformOrigin: "top left" }} />
              {!frameRoot ? <div className="customer-template-preview-loading" role="status">Preparing preview…</div> : null}
              {portal}
            </div>}
      </div>
    </section>
  );
}
