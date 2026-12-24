"use client";

import { useState } from "react";

export function SitePublicId({ publicId, compact = false }: { publicId: string; compact?: boolean }) {
  const [feedback, setFeedback] = useState("");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(publicId);
      setFeedback("Copied");
    } catch {
      setFeedback("Copy unavailable in this browser");
    }
  };
  const share = async () => {
    const text = "BringMyWeb website ID: " + publicId;
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: "BringMyWeb website ID", text });
        setFeedback("Shared");
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
        await copy();
      }
      return;
    }
    await copy();
  };

  const details = (
    <>
      <span className="site-public-id__label">Website ID</span>
      <code className="site-public-id__value">{publicId}</code>
      <div className="site-public-id__actions">
        <button type="button" onClick={() => void copy()}>Copy ID</button>
        <button type="button" onClick={() => void share()}>Share ID</button>
      </div>
      <span className="site-public-id__feedback" role="status" aria-live="polite">{feedback}</span>
    </>
  );

  return compact ? (
    <details className="site-public-id site-public-id--compact">
      <summary aria-label="Website ID, copy and share options">⋯</summary>
      <div className="site-public-id__details">{details}</div>
    </details>
  ) : (
    <div className="site-public-id" aria-label={"Website ID " + publicId}>{details}</div>
  );
}
