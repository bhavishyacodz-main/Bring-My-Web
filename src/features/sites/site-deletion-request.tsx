"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

function formatDeadline(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "the recovery deadline could not be verified"
    : new Intl.DateTimeFormat("en-IN", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Asia/Kolkata",
      }).format(date) + " IST";
}

export function SiteDeletionRequest({ siteId, siteName, recoveryAvailable }: { siteId: string; siteName: string; recoveryAvailable: boolean }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const requestDeletion = async () => {
    if (working || confirmation.trim() !== siteName.trim()) return;
    setWorking(true);
    setError("");
    setSuccess("");
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 10_000);
    try {
      const response = await fetch("/api/sites/" + encodeURIComponent(siteId) + "/deletion", {
        method: "POST",
        cache: "no-store",
        signal: controller.signal,
      });
      const result = await response.json().catch(() => null) as {
        status?: string;
        requestedAt?: string;
        graceUntil?: string;
        error?: string;
      } | null;
      if (!response.ok || result?.status !== "pending" ||
          typeof result.requestedAt !== "string" || !Number.isFinite(Date.parse(result.requestedAt)) ||
          typeof result.graceUntil !== "string" || !Number.isFinite(Date.parse(result.graceUntil))) {
        if (response.status === 403) {
          throw new Error(result?.error ?? "Please sign in again before requesting website deletion.");
        }
        throw new Error(result?.error ?? "The deletion request could not be confirmed. Your website has not been marked for deletion.");
      }
      setSuccess("Deletion request submitted. Your website is temporarily offline. You can restore it until " + formatDeadline(result.graceUntil) + ".");
      setConfirmation("");
      setConfirming(false);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error && cause.name === "AbortError"
        ? "The request timed out. Refresh My Sites to check whether it was received."
        : cause instanceof Error ? cause.message : "The deletion request could not be completed.");
    } finally {
      window.clearTimeout(timeout);
      setWorking(false);
    }
  };

  if (!recoveryAvailable) {
    return <p className="bmw-site-deletion-unavailable" role="note">Deletion is disabled for this sign-in method until secure account recovery is available.</p>;
  }

  return (
    <div className="bmw-site-deletion-request">
      <button className="sites-secondary-button sites-secondary-button--small" type="button" onClick={() => { setError(""); setConfirming(true); }}>
        Delete website
      </button>
      {success ? <p role="status">{success}</p> : null}
      {confirming ? (
        <section className="bmw-site-delete-confirmation" role="dialog" aria-modal="true" aria-labelledby={"site-delete-title-" + siteId}>
          <h3 id={"site-delete-title-" + siteId}>Delete {siteName}?</h3>
          <p>Your website will go offline immediately. Its saved content and records remain available during the recovery window. This request does not permanently erase your data.</p>
          <label htmlFor={"site-delete-confirm-" + siteId}>Type the website name to confirm</label>
          <input
            id={"site-delete-confirm-" + siteId}
            value={confirmation}
            onChange={event => setConfirmation(event.target.value)}
            autoComplete="off"
            disabled={working}
          />
          {error ? <p role="alert">{error}</p> : null}
          <div>
            <button className="sites-secondary-button" type="button" onClick={() => { setConfirming(false); setConfirmation(""); }} disabled={working}>Keep website</button>
            <button className="sites-secondary-button" type="button" onClick={() => void requestDeletion()} disabled={working || confirmation.trim() !== siteName.trim()}>{working ? "Submitting…" : "Confirm deletion request"}</button>
          </div>
        </section>
      ) : null}
    </div>
  );
}
