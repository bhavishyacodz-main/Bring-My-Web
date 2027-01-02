"use client";

import { SiteLinkEditor } from "./site-link-editor";

import { QRCodeCanvas } from "qrcode.react";
import { checkPublishedSite } from "./public-availability";
import { useEffect, useMemo, useRef, useState } from "react";

type Availability = "idle" | "checking" | "live" | "offline" | "unavailable";

export function SitePublicLink({
  siteId, siteName, publicSlug, publicOrigin, publishedVersion, showVisitLink = true,
}: {
  siteId: string;
  siteName: string;
  publicSlug?: string;
  publicOrigin: string;
  publishedVersion?: number | null;
  showVisitLink?: boolean;
}) {
  const [feedback, setFeedback] = useState("");
  const [checkResult, setCheckResult] = useState<{ path: string; version: number | null | undefined; availability: Availability; verifiedAt: string | null } | null>(null);
  const [shouldCheck, setShouldCheck] = useState(false);
  const sectionRef = useRef<HTMLElement | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [showManualCopy, setShowManualCopy] = useState(false);
  const publicPath = "/s/" + encodeURIComponent(publicSlug ?? siteId);
  const canonicalUrl = useMemo(() => {
    try {
      const origin = new URL(publicOrigin);
      const localHost = ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname);
      if ((origin.protocol !== "https:" && !(origin.protocol === "http:" && localHost)) || origin.pathname !== "/" || origin.search || origin.hash) return null;
      return new URL(publicPath, origin.origin).toString();
    } catch {
      return null;
    }
  }, [publicOrigin, publicPath]);

  useEffect(() => {
    const element = sectionRef.current;
    if (!element || shouldCheck) return;
    if (typeof IntersectionObserver === "undefined") {
      const timer = window.setTimeout(() => setShouldCheck(true), 0);
      return () => window.clearTimeout(timer);
    }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        setShouldCheck(true);
        observer.disconnect();
      }
    }, { rootMargin: "120px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, [shouldCheck]);

  useEffect(() => {
    if (!shouldCheck || !canonicalUrl) return;
    let active = true;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 8_000);
    const finish = (availability: Availability, verifiedAt: string | null) => {
      if (active) setCheckResult({ path: canonicalUrl, version: publishedVersion, availability, verifiedAt });
    };
    checkPublishedSite(new URL(canonicalUrl), siteId, controller.signal)
      .then(status => finish(status, status === "live" ? new Date().toISOString() : null))
      .catch(() => finish("unavailable", null))
      .finally(() => window.clearTimeout(timeout));
    return () => {
      active = false;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [canonicalUrl, siteId, publishedVersion, retryKey, shouldCheck]);

  const currentAvailability: Availability = !canonicalUrl
    ? "unavailable"
    : checkResult && checkResult.path === canonicalUrl && checkResult.version === publishedVersion
      ? checkResult.availability
      : shouldCheck ? "checking" : "idle";
  const verifiedAt = checkResult && checkResult.path === canonicalUrl && checkResult.version === publishedVersion ? checkResult.verifiedAt : null;

  const copy = async (successMessage = "Website link copied") => {
    if (!canonicalUrl) {
      setFeedback("Website address is not configured. Please contact support.");
      setShowManualCopy(false);
      return;
    }
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(canonicalUrl);
      setFeedback(successMessage);
      setShowManualCopy(false);
    } catch {
      setFeedback("Copy is unavailable here. Select and copy the website address below.");
      setShowManualCopy(true);
    }
  };

  const share = async () => {
    if (!canonicalUrl) {
      setFeedback("Website address is not configured. Please contact support.");
      return;
    }
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: siteName, url: canonicalUrl });
        setFeedback("Share sheet opened");
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
        await copy("Sharing was unavailable. Website link copied instead.");
      }
      return;
    }
    await copy("Sharing is unavailable. Website link copied instead.");
  };

  const availabilityLabel = currentAvailability === "idle"
    ? "Published · availability not checked yet"
    : currentAvailability === "checking"
      ? "Checking website availability…"
      : currentAvailability === "live"
        ? "Website is live" + (verifiedAt ? " · checked " + new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(verifiedAt)) + " IST" : "")
        : currentAvailability === "offline"
          ? "Website could not be found"
          : "Website availability could not be verified";

  return (
    <section ref={sectionRef} className="workspace-site-public-link" aria-label="Public website link">
      <span className="workspace-site-live-note" role="status" data-site-id={siteId}>{availabilityLabel}</span>
      {canonicalUrl && currentAvailability !== "live" ? <button className="sites-secondary-button" type="button" onClick={() => { setShouldCheck(true); setCheckResult(null); setRetryKey(value => value + 1); }} disabled={currentAvailability === "checking"}>{currentAvailability === "idle" ? "Check availability" : currentAvailability === "checking" ? "Checking…" : "Retry check"}</button> : currentAvailability === "live" && showVisitLink ? <a className="sites-secondary-button" href={canonicalUrl ?? undefined} target="_blank" rel="noopener noreferrer">View website</a> : null}
      {canonicalUrl ? <code className="workspace-site-public-url" aria-label="Full public website address">{canonicalUrl}</code> : null}
      {currentAvailability !== "live" && canonicalUrl ? <span className="workspace-site-live-note">The website link is not confirmed live yet.</span> : null}
      {!canonicalUrl ? <span>Website address unavailable</span> : null}
      <SiteLinkEditor siteId={siteId} publicSlug={publicSlug} publicOrigin={publicOrigin} />
      <button className="sites-secondary-button" type="button" onClick={() => void copy()} disabled={!canonicalUrl}>Copy link</button>
      <button className="sites-secondary-button" type="button" onClick={() => void share()} disabled={!canonicalUrl}>Share</button>
      {canonicalUrl && currentAvailability==="live" && <>
        <a className="sites-secondary-button" href={"https://wa.me/?text="+encodeURIComponent(canonicalUrl)} target="_blank" rel="noopener noreferrer">WhatsApp</a>
        <details><summary>Share QR code</summary>
          <QRCodeCanvas value={canonicalUrl} size={220} marginSize={4} title="Website QR code" />
          <button type="button" className="sites-secondary-button" onClick={e=>{
            const canvas=e.currentTarget.parentElement?.querySelector("canvas");
            if(!canvas)return;
            const a=document.createElement("a");a.href=canvas.toDataURL();a.download="website-qr.png";a.click();
          }}>Download QR</button>
        </details>
      </>}
      {showManualCopy && canonicalUrl ? <label className="workspace-site-manual-url">Website address<input readOnly value={canonicalUrl} onFocus={event => event.currentTarget.select()} aria-label="Select and copy website address" /></label> : null}
      <span className="workspace-site-link-feedback" role="status" aria-live="polite">{feedback}</span>
    </section>
  );
}
