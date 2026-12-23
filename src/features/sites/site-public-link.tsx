"use client";

import { useState } from "react";

export function SitePublicLink({ siteId, publicSlug }: { siteId: string; publicSlug?: string }) {
  const [feedback, setFeedback] = useState("");
  const publicPath = "/s/" + encodeURIComponent(publicSlug ?? siteId);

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

  return (
    <>
      <a className="sites-secondary-button" href={publicPath} target="_blank" rel="noopener noreferrer">View live</a>
      <button className="sites-secondary-button" type="button" onClick={() => void copy()}>Copy public link</button>
      <button className="sites-secondary-button" type="button" onClick={() => void share()}>Share public link</button>
      <span className="sr-only" role="status" aria-live="polite">{feedback}</span>
    </>
  );
}
