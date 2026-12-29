"use client";

import { useEffect, useRef, useState } from "react";

export function EnquiryMessage({ siteId, enquiryId, consentLabel }: { siteId: string; enquiryId: string; consentLabel: string }) {
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [copyFeedback, setCopyFeedback] = useState("");
  const request = useRef<AbortController | null>(null);
  const requestSequence = useRef(0);
  const inFlight = useRef(false);

  useEffect(() => () => {
    requestSequence.current += 1;
    request.current?.abort();
    request.current = null;
  }, []);

  async function loadMessage(force = false) {
    if (inFlight.current && !request.current?.signal.aborted) return;
    if (message !== null && !force) return;

    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const sequence = ++requestSequence.current;
    inFlight.current = true;
    const timeout = window.setTimeout(() => controller.abort(), 12000);
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/dashboard/enquiries/" + encodeURIComponent(enquiryId) + "?site=" + encodeURIComponent(siteId), {
        cache: "no-store", signal: controller.signal,
      });
      let result: { message?: unknown };
      try { result = await response.json() as { message?: unknown }; }
      catch { throw new Error("Couldn't load this enquiry. Check your connection and try again."); }
      if (!response.ok) {
        if (response.status === 401 || response.status === 403) throw new Error("Your session may have expired. Sign in again and retry.");
        if (response.status === 404) throw new Error("This enquiry is no longer available.");
        throw new Error("Couldn't load this enquiry. Check your connection and try again.");
      }
      if (typeof result.message !== "string") throw new Error("The message response was incomplete. Please retry.");
      if (sequence === requestSequence.current && !controller.signal.aborted) setMessage(result.message);
    } catch (cause) {
      if (sequence === requestSequence.current && !controller.signal.aborted) {
        setError(cause instanceof Error ? cause.message : "Couldn't load this enquiry. Check your connection and try again.");
      }
    } finally {
      window.clearTimeout(timeout);
      if (sequence === requestSequence.current) {
        request.current = null;
        inFlight.current = false;
        setLoading(false);
      }
    }
  }

  function closeMessageRequest() {
    requestSequence.current += 1;
    request.current?.abort();
    request.current = null;
    inFlight.current = false;
    setLoading(false);
  }

  async function copyMessage() {
    if (message === null) return;
    try {
      await navigator.clipboard.writeText(message);
      setError("");
      setCopyFeedback("Message copied");
      window.setTimeout(() => setCopyFeedback(""), 2500);
    } catch {
      setCopyFeedback("Clipboard unavailable. Select the message text to copy it manually.");
    }
  }

  return (
    <details className="bmw-enquiry-details" onToggle={(event) => {
      if (event.currentTarget.open) void loadMessage();
      else closeMessageRequest();
    }}>
      <summary>{message === null ? "Read full message" : "Hide full message"}</summary>
      {loading ? <p className="bmw-enquiry-message" role="status">Loading message…</p> : null}
      {error ? <div className="bmw-enquiry-action-error" role="alert">{error}<button type="button" disabled={loading} onClick={() => void loadMessage(true)}>Retry loading message</button></div> : null}
      {message !== null ? <>
        <p className="bmw-enquiry-message">{message || "No message provided."}</p>
        <button type="button" onClick={() => void copyMessage()}>Copy message</button>
        {copyFeedback ? <small role="status" className="bmw-enquiry-copy-feedback">{copyFeedback}</small> : null}
      </> : null}
      <small className="bmw-enquiry-consent">{consentLabel}</small>
    </details>
  );
}
