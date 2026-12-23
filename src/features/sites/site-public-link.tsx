"use client";

import { useEffect, useState } from "react";

type Availability = "checking" | "live" | "offline" | "unavailable";

export function SitePublicLink({ siteId, publicSlug }: { siteId: string; publicSlug?: string }) {
  const [feedback, setFeedback] = useState("");
  const [availability, setAvailability] = useState<Availability>("checking");
  const [verifiedAt, setVerifiedAt] = useState<string | null>(null);
  const publicPath = "/s/" + encodeURIComponent(publicSlug ?? siteId);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    fetch(publicPath, { method: "HEAD", cache: "no-store", signal: controller.signal })
      .then((response) => {
        if (!active) return;
        setAvailability(response.ok ? "live" : "offline");
        setVerifiedAt(response.ok ? new Date().toISOString() : null);
      })
      .catch(() => {
        if (active) setAvailability("unavailable");
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [publicPath]);

  const copy = async () => {
    try {
      const publicUrl = new URL(publicPath, window.location.origin).toString();
      await navigator.clipboard.writeText(publicUrl);
      setFeedback("Public link copied");
    } catch {
      setFeedback("Copy unavailable in this browser");
    }
  };

  const share = async () => {
    const publicUrl = new URL(publicPath, window.location.origin).toString();
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: "My website", url: publicUrl });
        setFeedback("Link shared");
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
        await copy();
      }
      return;
    }
    await copy();
  };

  const availabilityLabel = availability === "checking"
    ? "Published · checking availability"
    : availability === "live"
      ? "Live · verified" + (verifiedAt ? " at " + new Intl.DateTimeFormat("en-IN", { timeStyle: "short" }).format(new Date(verifiedAt)) : "")
      : availability === "offline"
        ? "Published · public link unavailable"
        : "Published · availability check unavailable";

  return (
    <>
      <span className="workspace-site-live-note" role="status" data-site-id={siteId}>{availabilityLabel}</span>
      <a className="sites-secondary-button" href={publicPath} target="_blank" rel="noopener noreferrer">View live</a>
      <button className="sites-secondary-button" type="button" onClick={() => void copy()}>Copy public link</button>
      <button className="sites-secondary-button" type="button" onClick={() => void share()}>Share public link</button>
      <span className="sr-only" role="status" aria-live="polite">{feedback}</span>
    </>
  );
}
