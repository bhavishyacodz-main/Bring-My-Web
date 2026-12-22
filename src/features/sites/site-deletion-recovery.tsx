"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type Props = { siteId: string; ownerId: string; ownerEmail: string; requestedAt: string; graceUntil: string; compact?: boolean };

export function SiteDeletionRecovery({ siteId, ownerId, ownerEmail, requestedAt, graceUntil, compact = false }: Props) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const requestedDate = new Date(requestedAt);
  const validRequestedDate = Number.isFinite(requestedDate.getTime());
  const deadline = new Date(graceUntil);
  const validDeadline = Number.isFinite(deadline.getTime());
  const canCancel = validDeadline && now < deadline.getTime();

  useEffect(() => {
    const updateNow = () => setNow(Date.now());
    const timer = window.setInterval(updateNow, 15_000);
    window.addEventListener("focus", updateNow);
    document.addEventListener("visibilitychange", updateNow);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", updateNow);
      document.removeEventListener("visibilitychange", updateNow);
    };
  }, []);

  const cancelRequest = async () => {
    if (!password || working || !canCancel || !ownerEmail) return;
    setWorking(true);
    setError("");
    try {
      const supabase = createClient();

      // Confirm the currently active cookie-backed identity before step-up.
      // Never let a recovery panel silently switch the browser to another account.
      const { data: currentUser, error: currentUserError } = await supabase.auth.getUser();
      if (currentUserError || currentUser.user?.id !== ownerId) {
        throw new Error("Your signed-in account no longer matches this website. Refresh the page and sign in again.");
      }

      const { data: previousSession, error: sessionError } = await supabase.auth.getSession();
      const previous = previousSession.session;
      if (sessionError || previous?.user?.id !== ownerId || !previous.access_token || !previous.refresh_token) {
        throw new Error("Your session could not be safely preserved. Refresh the page and sign in again.");
      }

      const { data, error: authError } = await supabase.auth.signInWithPassword({ email: ownerEmail, password });
      if (authError || !data.user || !data.session) {
        throw new Error("Reauthentication failed. Check your password and try again.");
      }

      if (data.user.id !== ownerId) {
        // A valid password for a different account must not strand the owner
        // in the wrong account. Restore the previously verified owner session.
        const { error: restoreError } = await supabase.auth.setSession({
          access_token: previous.access_token,
          refresh_token: previous.refresh_token,
        });
        if (restoreError) {
          await supabase.auth.signOut();
          throw new Error("The account did not match, and your previous session could not be restored. Please sign in again.");
        }
        throw new Error("Use the account that owns this website. Your previous session has been restored.");
      }

      const response = await fetch("/api/sites/" + encodeURIComponent(siteId) + "/deletion", { method: "DELETE", cache: "no-store" });
      const result = await response.json() as { error?: string; status?: string };
      if (!response.ok || result.status !== "cancelled") throw new Error(result.error ?? "The deletion request could not be cancelled.");
      setPassword("");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The deletion request could not be cancelled.");
    } finally {
      setWorking(false);
    }
  };

  return <section className={"bmw-deletion-panel" + (compact ? " bmw-deletion-panel--compact" : "")} aria-labelledby={"bmw-deletion-heading-" + siteId}>
    <div>
      <p className="bmw-deletion-kicker">WEBSITE DELETION REQUEST</p>
      <h2 id={"bmw-deletion-heading-" + siteId}>Website access is paused</h2>
      <p>A deletion request is pending. Public serving is disabled, and editing, saving, publishing, restoring versions and media uploads are paused.</p>
      <p><strong>Requested:</strong> {validRequestedDate ? <time dateTime={requestedAt}>{requestedDate.toLocaleString()}</time> : "Unavailable"}</p>
      <p><strong>Recovery deadline:</strong> {validDeadline ? <time dateTime={graceUntil}>{deadline.toLocaleString()}</time> : "Unavailable — contact support before attempting recovery."}</p>
      <p className="bmw-deletion-important">The recovery window does not automatically remove data. A destructive purge has not been implemented; your website data remains stored.</p>
    </div>
    {canCancel && ownerEmail ? <form className="bmw-deletion-recovery" onSubmit={(event) => { event.preventDefault(); void cancelRequest(); }}>
      <label htmlFor={"bmw-deletion-password-" + siteId}>Re-enter your account password to cancel</label>
      <input id={"bmw-deletion-password-" + siteId} type="password" autoComplete="current-password" required aria-describedby={"bmw-deletion-help-" + siteId + (error ? " bmw-deletion-error-" + siteId : "")} value={password} onChange={(event) => setPassword(event.target.value)} disabled={working} />
      <button type="submit" disabled={working || !password}>{working ? "Verifying…" : "Reauthenticate and cancel request"}</button>
      <small id={"bmw-deletion-help-" + siteId}>Cancellation is available only before the deadline and requires the same account that owns this website. This recovery flow currently supports email-and-password accounts only. OAuth sign-in and provider-based reauthentication are not configured in this release.</small>
    </form> : canCancel ? <p className="bmw-deletion-important">This account has no email address available for password reauthentication. This recovery screen cannot complete cancellation for this account.</p> : <p className="bmw-deletion-important">{validDeadline ? "The recovery deadline has passed. Cancellation is no longer available through this screen." : "The recovery deadline could not be read. Contact support for assistance."}</p>}
    {error ? <p className="bmw-deletion-error" id={"bmw-deletion-error-" + siteId} role="alert">{error}</p> : null}
  </section>;
}
