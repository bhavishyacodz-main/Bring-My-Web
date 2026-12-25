"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { AccountRecoveryMethod } from "./site-types";

function formatDeadline(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "the recovery deadline could not be verified"
    : new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(date) + " IST";
}

export function SiteDeletionRequest({
  siteId, siteName, ownerId, ownerEmail, recoveryMethod,
}: {
  siteId: string;
  siteName: string;
  ownerId: string;
  ownerEmail: string;
  recoveryMethod: AccountRecoveryMethod;
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const startGoogleVerification = async () => {
    setWorking(true);
    setError("");
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 10_000);
    try {
      const response = await fetch("/api/sites/" + encodeURIComponent(siteId) + "/deletion/reauth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "request" }),
        cache: "no-store",
        signal: controller.signal,
      });
      const result = await response.json().catch(() => null) as { url?: string; error?: string } | null;
      if (!response.ok || !result || typeof result.url !== "string" || !/^https:\/\//i.test(result.url)) {
        throw new Error(result?.error ?? "Google verification could not be started.");
      }
      window.location.assign(result.url);
    } catch (cause) {
      setError(cause instanceof Error && cause.name === "AbortError"
        ? "Google verification timed out. Please try again."
        : cause instanceof Error ? cause.message : "Google verification could not be started.");
      setWorking(false);
    } finally {
      window.clearTimeout(timeout);
    }
  };

  const requestWithPassword = async () => {
    if (!password || !ownerEmail || working) return;
    setWorking(true);
    setError("");
    try {
      const supabase = createClient();
      const { data: previousData, error: previousError } = await supabase.auth.getSession();
      const previous = previousData.session;
      if (previousError || !previous || previous.user.id !== ownerId || !previous.access_token || !previous.refresh_token) {
        throw new Error("Your signed-in account could not be verified. Refresh My Sites and sign in again.");
      }
      const { data, error: authError } = await supabase.auth.signInWithPassword({ email: ownerEmail, password });
      if (authError || !data.user || !data.session) throw new Error("Password verification failed. Check your password and try again.");
      if (data.user.id !== ownerId) {
        const { error: restoreError } = await supabase.auth.setSession({ access_token: previous.access_token, refresh_token: previous.refresh_token });
        if (restoreError) {
          await supabase.auth.signOut({ scope: "local" });
          throw new Error("The account did not match and the previous session could not be restored. Please sign in again.");
        }
        throw new Error("Use the account that owns this website. Your previous session has been restored.");
      }

      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 10_000);
      try {
        const response = await fetch("/api/sites/" + encodeURIComponent(siteId) + "/deletion", {
          method: "POST", cache: "no-store", signal: controller.signal,
        });
        const result = await response.json().catch(() => null) as { status?: string; graceUntil?: string; error?: string } | null;
        if (!response.ok || result?.status !== "pending" || typeof result.graceUntil !== "string" || !Number.isFinite(Date.parse(result.graceUntil))) {
          throw new Error(result?.error ?? "The deletion request could not be confirmed. Your website has not been marked for deletion.");
        }
        setSuccess("Deletion request submitted. Your website is temporarily offline. Your data remains stored; recovery is available until " + formatDeadline(result.graceUntil) + ".");
        setPassword("");
        setConfirming(false);
        router.refresh();
      } catch (cause) {
        throw cause instanceof Error && cause.name === "AbortError"
          ? new Error("The request timed out. Refresh My Sites to check whether it was received.")
          : cause;
      } finally {
        window.clearTimeout(timeout);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The deletion request could not be completed.");
    } finally {
      setWorking(false);
    }
  };

  if (recoveryMethod === "unsupported") {
    return <p className="bmw-site-deletion-unavailable" role="note">Website deletion is unavailable until a supported account recovery method is linked.</p>;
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
          <p>This pauses public access to your website. Your saved content and records remain stored. This request does not permanently erase your data.</p>
          <label htmlFor={"site-delete-confirm-" + siteId}>Type the website name to confirm</label>
          <input id={"site-delete-confirm-" + siteId} value={confirmation} onChange={event => setConfirmation(event.target.value)} autoComplete="off" disabled={working} />
          {recoveryMethod === "password" ? <>
            <label htmlFor={"site-delete-password-" + siteId}>Confirm your account password</label>
            <div className="bmw-site-delete-password">
              <input id={"site-delete-password-" + siteId} type={showPassword ? "text" : "password"} autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} disabled={working} />
              <button type="button" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? "Hide password" : "Show password"}>{showPassword ? "Hide" : "Show"}</button>
            </div>
          </> : <p>Google will verify that you own this account before the request is submitted.</p>}
          {error ? <p role="alert">{error}</p> : null}
          <div>
            <button className="sites-secondary-button" type="button" onClick={() => { setConfirming(false); setConfirmation(""); setPassword(""); }} disabled={working}>Keep website</button>
            {recoveryMethod === "google"
              ? <button className="sites-secondary-button" type="button" onClick={() => void startGoogleVerification()} disabled={working || confirmation.trim() !== siteName.trim()}>{working ? "Connecting…" : "Verify with Google and continue"}</button>
              : <button className="sites-secondary-button" type="button" onClick={() => void requestWithPassword()} disabled={working || confirmation.trim() !== siteName.trim() || !password}>{working ? "Verifying…" : "Verify and submit request"}</button>}
          </div>
        </section>
      ) : null}
    </div>
  );
}
