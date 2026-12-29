"use client";

import { useState, type FormEvent } from "react";

export function OwnerComplimentaryTrialConsole({ target }: { target?: { customer: string; id: string; template: string } } = {}) {
  const [ownerId, setOwnerId] = useState(target?.customer ?? "");
  const [siteId, setSiteId] = useState(target?.id ?? "");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function grant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/owner/trials", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ownerId: ownerId.trim(), siteId: siteId.trim(), reason: reason.trim() }),
      });
      const result = await response.json() as { error?: string; expiresAt?: string };
      if (!response.ok || !result.expiresAt) throw new Error(result.error ?? "Trial grant failed.");
      setMessage("24-hour complimentary access approved. Expires: " + new Date(result.expiresAt).toLocaleString());
      setReason("");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Trial grant failed."); }
    finally { setBusy(false); }
  }
  return <section className="owner-console-section" aria-labelledby="owner-trial-heading">
    <div className="owner-console-section-heading"><div><h2 id="owner-trial-heading">Complimentary 24-hour access</h2><p>Owner-approved once per customer account. A reason is required and recorded in the audit log.</p></div></div>
    <form className="owner-refund-card owner-refund-actions" onSubmit={grant}>
      <label>Customer user ID<input readOnly={!!target} required value={ownerId} onChange={(e) => setOwnerId(e.target.value)} placeholder="Supabase auth user UUID" /></label>
      <label>Website ID<input required value={siteId} readOnly={!!target} onChange={(e) => setSiteId(e.target.value)} placeholder="Customer website UUID" /></label>
      <label>Approval reason<textarea required minLength={10} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
      <button className="sites-primary-button" type="submit" disabled={busy}>{busy ? "Approving…" : "Approve 24-hour access"}</button>
      {message ? <p className="billing-notice" role="status">{message}</p> : null}
    </form>
  </section>;
}
