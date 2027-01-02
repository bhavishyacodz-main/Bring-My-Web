"use client";

import { Link2, Check } from "lucide-react";
import { useEffect, useState } from "react";

export function TemplateShare({ name, path }: { name: string; path: string }) {
  const [status, setStatus] = useState("");
  useEffect(() => {
    if (status !== "Link copied") return;
    const timer = window.setTimeout(() => setStatus(""), 2200);
    return () => window.clearTimeout(timer);
  }, [status]);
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
    <div className="market-share">
      <button type="button" title="Copy template link" aria-label={"Copy template link for " + name} onClick={copy}>
        {status === "Link copied" ? <Check size={18} aria-hidden="true"/> : <Link2 size={18} aria-hidden="true"/>}
      </button>
      <span role="status">{status.startsWith("http")
        ? <input aria-label="Copy this template link" readOnly value={status} onFocus={e => e.target.select()} />
        : status}</span>
    </div>
  );
}
