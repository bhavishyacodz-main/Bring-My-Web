"use client";

import { useEffect, useMemo, useRef, useState } from "react";

type Availability = "idle" | "checking" | "live" | "offline" | "unavailable";

export function SitePublicLink({
  siteId,
  siteName,
  publicSlug,
  publicOrigin,
}: {
  siteId: string;
  siteName: string;
  publicSlug?: string;
  publicOrigin: string;
}) {
  const [feedback, setFeedback] = useState("");
  const [availability, setAvailability] = useState<Availability>("idle");
  const [shouldCheck, setShouldCheck] = useState(false);
  const sectionRef = useRef<HTMLElement | null>(null);
  const [verifiedAt, setVerifiedAt] = useState<string | null>(null);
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
      setShouldCheck(true);
      return;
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
    if (!shouldCheck) return;
    if (!canonicalUrl) {
      setAvailability("unavailable");
      return;
    }
    const controller = new AbortController();
    let active = true;
    setAvailability("checking");
    setVerifiedAt(null);
    const timeout = window.setTimeout(() => controller.abort(), 8_000);
    fetch(canonicalUrl, { method: "HEAD", cache: "no-store", signal: controller.signal })
      .then((response) => {
        if (!active) return;
        const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
        if (response.status === 200 && contentType.includes("text/html")) {
          setAvailability("live");
          setVerifiedAt(new Date().toISOString());
        } else if (response.status === 404 || response.status === 410) {
          setAvailability("offline");
        } else {
          setAvailability("unavailable");
        }
      })
      .catch(() => {
        if (active) setAvailability("unavailable");
      })
      .finally(() => window.clearTimeout(timeout));
    return () => {
      active = false;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [canonicalUrl, retryKey, shouldCheck]);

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

  const availabilityLabel = availability === "idle"
    ? "Published · availability not checked yet"
    : availability === "checking"
    ? "Checking website availability…"
    : availability === "live"
      ? "Website is live" + (verifiedAt ? " · checked " + new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(verifiedAt)) + " IST" : "")
      : availability === "offline"
        ? "Website could not be found"
        : "Website availability could not be verified";

  return (
    <section ref={sectionRef} className="workspace-site-public-link" aria-label="Public website link">
      <span className="workspace-site-live-note" role="status" data-site-id={siteId}>{availabilityLabel}</span>
      {availability !== "live" ? <button className="sites-secondary-button" type="button" onClick={() => { setShouldCheck(true); setRetryKey(value => value + 1); }} disabled={availability === "checking"}>{availability === "idle" ? "Check availability" : availability === "checking" ? "Checking…" : "Retry check"}</button> : null}
      {canonicalUrl ? <a className="sites-secondary-button" href={canonicalUrl} target="_blank" rel="noopener noreferrer">View website</a> : <span>Website address unavailable</span>}
      <button className="sites-secondary-button" type="button" onClick={() => void copy()}>Copy link</button>
      <button className="sites-secondary-button" type="button" onClick={() => void share()}>Share</button>
      {showManualCopy && canonicalUrl ? <label className="workspace-site-manual-url">Website address<input readOnly value={canonicalUrl} onFocus={(event) => event.currentTarget.select()} aria-label="Select and copy website address" /></label> : null}
      <span className="workspace-site-link-feedback" role="status" aria-live="polite">{feedback}</span>
    </section>
  );
}
