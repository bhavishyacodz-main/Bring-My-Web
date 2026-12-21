"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type Props = { siteId: string; ownerId: string; ownerEmail: string; requestedAt: string; graceUntil: string; compact?: boolean };

export function SiteDeletionRecovery({ siteId, ownerId, ownerEmail, requestedAt, graceUntil, compact = false }: Props) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [cancelled, setCancelled] = useState(false);
  const deadline = new Date(graceUntil);
  const canCancel = Number.isFinite(deadline.getTime()) && Date.now() < deadline.getTime();

  const cancelRequest = async () => {
    if (!password || working || !canCancel || !ownerEmail) return;
    setWorking(true);
    setError("");
    try {
      const supabase = createClient();
      const { data, error: authError } = await supabase.auth.signInWithPassword({ email: ownerEmail, password });
      if (authError || !data.user) {
        throw new Error("Reauthentication failed. Check your password and try again.");
      }
      if (data.user.id !== ownerId) {
        await supabase.auth.signOut();
        throw new Error("Use the account that owns this website.");
      }
      const response = await fetch("/api/sites/" + encodeURIComponent(siteId) + "/deletion", { method: "DELETE", cache: "no-store" });
      const result = await response.json() as { error?: string; status?: string };
      if (!response.ok || result.status !== "cancelled") throw new Error(result.error ?? "The deletion request could not be cancelled.");
      setCancelled(true);
      setPassword("");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The deletion request could not be cancelled.");
    } finally {
      setWorking(false);
    }
  };

  if (cancelled) return <section className="bmw-deletion-panel" role="status"><strong>Deletion request cancelled</strong><p>Your website is available again. Refreshing its workspace status…</p></section>;

  return <section className={"bmw-deletion-panel" + (compact ? " bmw-deletion-panel--compact" : "")} aria-label="Pending website deletion">
    <div>
      <p className="bmw-deletion-kicker">WEBSITE DELETION REQUEST</p>
      <h2>Website access is paused</h2>
      <p>A deletion request is pending. Public serving is disabled, and editing, saving, publishing, restoring versions and media uploads are paused.</p>
      <p><strong>Requested:</strong> <time dateTime={requestedAt}>{new Date(requestedAt).toLocaleString()}</time></p>
      <p><strong>Recovery deadline:</strong> <time dateTime={graceUntil}>{deadline.toLocaleString()}</time></p>
      <p className="bmw-deletion-important">The recovery window does not automatically remove data. A destructive purge has not been implemented; your website data remains stored.</p>
    </div>
    {canCancel && ownerEmail ? <div className="bmw-deletion-recovery">
      <label htmlFor={"bmw-deletion-password-" + siteId}>Re-enter your account password to cancel</label>
      <input id={"bmw-deletion-password-" + siteId} type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} disabled={working} />
      <button type="button" onClick={() => void cancelRequest()} disabled={working || !password}>{working ? "Verifying…" : "Reauthenticate and cancel request"}</button>
      <small>Cancellation is available only before the deadline and requires the same account that owns this website.</small>
    </div> : canCancel ? <p className="bmw-deletion-important">This account has no email address available for password reauthentication. Contact support to recover this request.</p> : <p className="bmw-deletion-important">The recovery deadline has passed. Cancellation is no longer available through this screen.</p>}
    {error ? <p className="bmw-deletion-error" role="alert">{error}</p> : null}
  </section>;
}
