"use client";

import { useState } from "react";

export function TemplateShare({ name, path }: { name: string; path: string }) {
  const [status, setStatus] = useState("");
  async function copy() {
    const url = new URL(path, window.location.origin).href;
    try {
      await navigator.clipboard.writeText(url);
      setStatus("Link copied");
    } catch {
      setStatus(url);
    }
  }
  return (
    <div className="bm-share">
      <button type="button" aria-label={"Copy template link for " + name} onClick={copy}>
        Copy link ↗
      </button>
      <span role="status">{status.startsWith("http")
        ? <input aria-label="Copy this template link" readOnly value={status} onFocus={e => e.target.select()} />
        : status}</span>
    </div>
  );
}
