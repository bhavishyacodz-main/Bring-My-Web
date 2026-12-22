import { buildSamplePreview } from "../packages/sample-preview.js";
import React, { memo, useEffect, useMemo, useRef, useState } from "react";
let staticRendererPromise;
function loadStaticRenderer() {
  if (!staticRendererPromise) {
    staticRendererPromise = import("react-dom/server").then(module => module.renderToStaticMarkup).catch(error => { staticRendererPromise = undefined; throw error; });
  }
  return staticRendererPromise;
}

/* Render only the chosen section, using the same component and assets as the live canvas.
   The sandboxed frame prevents duplicate DOM IDs, focus, navigation and form submission. */
function ActualLayoutCover({ Renderer, document: siteDocument, section, designId, applyPreset, manifest, assetUrls, makePreviewDocument, fullPage = false, showSampleImages = false }) {
  const host = useRef(null);
  const frame = useRef(null);
  const [visible, setVisible] = useState(() => typeof IntersectionObserver === "undefined");
  const [staticRenderer, setStaticRenderer] = useState(null);
  const [rendererFailed, setRendererFailed] = useState(false);
  useEffect(() => {
    if (!visible || staticRenderer) return;
    let active = true;
    loadStaticRenderer().then(render => { if (active) { setRendererFailed(false); setStaticRenderer(() => render); } }).catch(() => { if (active) setRendererFailed(true); });
    return () => { active = false; };
  }, [visible, staticRenderer]);
  const [width, setWidth] = useState(0);
  const [height, setHeight] = useState(0);
  const [measured, setMeasured] = useState(0);
  const measurementCleanup = useRef(() => {});
  useEffect(() => () => measurementCleanup.current(), []);
  const bioCover = Boolean(makePreviewDocument);
  const [viewport, setViewport] = useState(() => typeof window !== "undefined" && window.innerWidth <= 760 ? 390 : bioCover ? 720 : 1024);
  const presetSection = useMemo(() => section && applyPreset ? applyPreset(section, designId, manifest) : section, [section, designId, applyPreset, manifest]);
  useEffect(() => {
    const node = host.current;
    if (!node) return;
    const measure = () => { setWidth(node.clientWidth); setHeight(node.clientHeight); setViewport(window.innerWidth <= 760 ? 390 : bioCover ? 720 : 1024); };
    measure();
    const resize = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    resize?.observe(node);
    window.addEventListener("resize", measure, { passive: true });
    const observer = typeof IntersectionObserver !== "undefined" ? new IntersectionObserver(entries => setVisible(previous => (bioCover && previous) || entries.some(entry => entry.isIntersecting)), { rootMargin: "80px" }) : null;
    observer?.observe(node);
    return () => { observer?.disconnect(); resize?.disconnect(); window.removeEventListener("resize", measure); };
  }, [bioCover]);
  const html = useMemo(() => {
    if (!visible || !staticRenderer || !Renderer || !presetSection) return "";
    try {
      const source = makePreviewDocument ? makePreviewDocument(siteDocument, section, designId) : siteDocument;
      const sections = source.sections.filter(item => item.id === section.id || (section.type === "footer" && item.type === "header")).map(item => item.id === section.id ? { ...(makePreviewDocument ? item : presetSection), enabled: true } : { ...item, enabled: false });
      const display = buildSamplePreview(manifest?.packageId, fullPage ? source : { ...source, sections }, assetUrls, showSampleImages);
      const markup = staticRenderer(React.createElement(Renderer, { document: display.document, preview: true, assetUrls: display.assetUrls, ...(bioCover ? { previewContextDocument: source } : {}) }));
      const styles = Array.from(window.document.querySelectorAll('style,link[rel="stylesheet"]')).map(node => node.outerHTML).join("");
      return '<!doctype html><html><head><meta charset="utf-8"><meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width, initial-scale=1"><base href="' + window.location.origin + '/">' + styles + '<style>html,body{margin:0!important;padding:0!important;overflow:hidden!important}body{min-height:0!important}main{min-height:0!important}*{animation:none!important;transition:none!important}header,footer{position:static!important}</style></head><body>' + markup + '</body></html>';
    } catch { return ""; }
  }, [visible, staticRenderer, Renderer, siteDocument, section, presetSection, assetUrls, makePreviewDocument, designId, fullPage, bioCover, manifest, showSampleImages]);
  useEffect(() => {
    if (!html) measurementCleanup.current();
  }, [html]);
  const measureFrame = () => {
    measurementCleanup.current();
    try {
      const doc = frame.current?.contentDocument;
      if (!doc?.body) return;
      // This frame intentionally has no script permission; repair broken sample
      // photos from the parent without relaxing its sandbox.
      const sampleListeners=[];
      for (const img of doc.querySelectorAll("img[data-sample-fallback]")) {
        const fallback=img.getAttribute("data-sample-fallback");
        if (!["/sample-content/shop-product.svg","/sample-content/shop-service.svg","/sample-content/study.svg","/sample-content/mentor.svg"].includes(fallback)) continue;
        const repair=()=>{if(img.getAttribute("src")!==fallback) img.src=fallback;};
        img.addEventListener("error",repair);
        sampleListeners.push([img,repair]);
        if(img.complete && img.naturalWidth===0) repair();
      }
      const target = !fullPage && Array.from(doc.querySelectorAll("[data-section-id]")).find(node => node.getAttribute("data-section-id") === section.id);
      const content = target || doc.body.firstElementChild || doc.body;
      const measure = () => setMeasured(Math.max(1, Math.ceil(content.getBoundingClientRect().bottom)));
      measure();
      const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
      observer?.observe(content);
      measurementCleanup.current = () => { observer?.disconnect(); for(const [img,repair] of sampleListeners) img.removeEventListener("error",repair); };
    } catch { /* frame remains noninteractive */ }
  };
  const frameMeasured = html ? measured : 0;
  const scale = Math.min(width / viewport || 1, height / (bioCover ? Math.min(frameMeasured || viewport,viewport * .78) : frameMeasured || viewport) || 1);
  return <span ref={host} className="bmw-actual-layout-cover" aria-hidden="true">
    {html ? <iframe ref={frame} title="Layout preview" tabIndex={-1} sandbox="allow-same-origin" srcDoc={html} onLoad={measureFrame} style={{width:viewport,height:viewport === 390 ? 844 : 768,transform:"translateX(-50%) scale("+scale+")", visibility: frameMeasured ? "visible" : "hidden"}}/> : <span className="bmw-actual-layout-cover-placeholder">{rendererFailed || (visible && staticRenderer) ? "Preview unavailable" : "Loading preview…"}</span>}
  </span>;
}
export default memo(ActualLayoutCover);
