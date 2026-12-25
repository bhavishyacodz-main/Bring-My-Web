"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { AccountRecoveryMethod } from "./site-types";

type Props = {
  siteId: string; ownerId: string; ownerEmail: string; requestedAt: string; graceUntil: string;
  recoveryMethod: AccountRecoveryMethod; serverNow?: string; compact?: boolean;
};

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Unavailable"
    : new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(date) + " IST";
}

export function SiteDeletionRecovery({
  siteId, ownerId, ownerEmail, requestedAt, graceUntil, recoveryMethod, serverNow, compact = false,
}: Props) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [now, setNow] = useState(() => {
    const parsed = serverNow ? Date.parse(serverNow) : Number.NaN;
    return Number.isFinite(parsed) ? parsed : Date.now();
  });
  const requested = Date.parse(requestedAt);
  const deadline = Date.parse(graceUntil);
  const validRequested = Number.isFinite(requested);
  const validDeadline = Number.isFinite(deadline);
  const validServerTime = Boolean(serverNow) && Number.isFinite(Date.parse(serverNow as string));
  const canCancel = validServerTime && validDeadline && now < deadline;

  useEffect(() => {
    const parsed = serverNow ? Date.parse(serverNow) : Number.NaN;
    const base = Number.isFinite(parsed) ? parsed : Date.now();
    const monotonicStart = performance.now();
    let timer: number | null = null;
    const update = () => {
      const next = base + (performance.now() - monotonicStart);
      setNow(next);
      if (timer !== null && (!Number.isFinite(deadline) || next >= deadline)) {
        window.clearInterval(timer);
        timer = null;
      }
    };
    update();
    if (Number.isFinite(deadline) && base < deadline) timer = window.setInterval(update, 60_000);
    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      if (timer !== null) window.clearInterval(timer);
      window.removeEventListener("focus", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, [serverNow, deadline]);

  const startGoogleVerification = async () => {
    setWorking(true);
    setError("");
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 10_000);
    try {
      const response = await fetch("/api/sites/" + encodeURIComponent(siteId) + "/deletion/reauth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel" }),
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

  const cancelWithPassword = async () => {
    if (!password || working || !canCancel || !ownerEmail) return;
    setWorking(true);
    setError("");
    try {
      const supabase = createClient();
      const { data: previousData, error: sessionError } = await supabase.auth.getSession();
      const previous = previousData.session;
      if (sessionError || !previous || previous.user.id !== ownerId || !previous.access_token || !previous.refresh_token) {
        throw new Error("Your signed-in account no longer matches this website. Refresh the page and sign in again.");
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
          method: "DELETE", cache: "no-store", signal: controller.signal,
        });
        const result = await response.json().catch(() => null) as { error?: string; status?: string } | null;
        if (!response.ok || result?.status !== "cancelled") {
          throw new Error(result?.error ?? "The website could not be restored. Refresh the page and try again.");
        }
        setPassword("");
        router.refresh();
      } catch (cause) {
        throw cause instanceof Error && cause.name === "AbortError"
          ? new Error("The request timed out. Refresh the page to check whether the website was restored.")
          : cause;
      } finally {
        window.clearTimeout(timeout);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The website could not be restored.");
    } finally {
      setWorking(false);
    }
  };

  return <section className={"bmw-deletion-panel" + (compact ? " bmw-deletion-panel--compact" : "")} aria-labelledby={"bmw-deletion-heading-" + siteId}>
    <div>
      <p className="bmw-deletion-kicker">WEBSITE DELETION REQUEST</p>
      <h2 id={"bmw-deletion-heading-" + siteId}>Website access is paused</h2>
      <p>A deletion request is pending. Public serving and website editing are paused until the request is cancelled.</p>
      <p><strong>Requested:</strong> {validRequested ? <time dateTime={requestedAt}>{formatDate(requestedAt)}</time> : "Unavailable"}</p>
      <p><strong>Recovery deadline:</strong> {validDeadline ? <time dateTime={graceUntil}>{formatDate(graceUntil)}</time> : "Unavailable — contact support."}</p>
      <p className="bmw-deletion-important">Your website data remains stored. The recovery window does not automatically erase it, and permanent deletion is not performed by this request.</p>
    </div>
    {canCancel && recoveryMethod === "google" ? <div className="bmw-deletion-recovery">
      <p>Verify the Google account that owns this website to restore access.</p>
      <button type="button" onClick={() => void startGoogleVerification()} disabled={working}>{working ? "Connecting to Google…" : "Restore with Google"}</button>
    </div> : canCancel && recoveryMethod === "password" && ownerEmail ? <form className="bmw-deletion-recovery" onSubmit={(event) => { event.preventDefault(); void cancelWithPassword(); }}>
      <label htmlFor={"bmw-deletion-password-" + siteId}>Verify your account password to restore</label>
      <div className="bmw-site-delete-password">
        <input id={"bmw-deletion-password-" + siteId} type={showPassword ? "text" : "password"} autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} disabled={working} />
        <button type="button" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? "Hide password" : "Show password"}>{showPassword ? "Hide" : "Show"}</button>
      </div>
      <button type="submit" disabled={working || !password}>{working ? "Verifying…" : "Verify and restore website"}</button>
      <small>Only the account that owns this website can restore it. The server checks the recovery deadline and recent authentication.</small>
    </form> : canCancel ? <p className="bmw-deletion-important">A supported recovery method is not linked to this account. Contact support before the recovery deadline.</p> : <p className="bmw-deletion-important">{!validServerTime ? "The current server time could not be verified. Refresh the page before attempting recovery." : validDeadline ? "The recovery deadline has passed. Contact support if you need help." : "The recovery deadline could not be verified. Contact support for assistance."}</p>}
    {error ? <p className="bmw-deletion-error" role="alert">{error}</p> : null}
  </section>;
}
