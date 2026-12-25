"use client";

import { useState } from "react";

export function EnquiryMessage({ enquiryId, consentLabel }: { enquiryId: string; consentLabel: string }) {
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function loadMessage() {
    if (message !== null || loading) return;
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/dashboard/enquiries/" + encodeURIComponent(enquiryId), { cache: "no-store" });
      const result = await response.json() as { message?: string; error?: string };
      if (!response.ok) throw new Error("Couldn't load this enquiry. Check your connection and try again.");
      setMessage(typeof result.message === "string" ? result.message : "");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Couldn't load this enquiry. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <details className="bmw-enquiry-details" onToggle={(event) => {
      if (event.currentTarget.open) void loadMessage();
    }}>
      <summary>View enquiry</summary>
      {loading ? <p className="bmw-enquiry-message" role="status">Loading message…</p> : null}
      {error ? <p className="bmw-enquiry-action-error" role="alert">{error}</p> : null}
      {message !== null ? <p className="bmw-enquiry-message">{message || "No message provided."}</p> : null}
      <small className="bmw-enquiry-consent">{consentLabel}</small>
    </details>
  );
}
