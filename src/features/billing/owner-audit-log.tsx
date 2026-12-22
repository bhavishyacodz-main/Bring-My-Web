"use client";

import { useCallback, useEffect, useState } from "react";

type AuditEntry = {
  id: string;
  actor_id: string;
  action: string;
  target_type: string;
  target_id: string;
  reason: string;
  created_at: string;
};

export function OwnerAuditLog() {
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/owner/audit-log", { cache: "no-store" });
      const result = await response.json() as { entries?: AuditEntry[]; error?: string };
      if (!response.ok || !Array.isArray(result.entries)) {
        throw new Error(result.error ?? "Owner audit history could not be loaded.");
      }
      setEntries(result.entries);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Owner audit history could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => { void load(); }, 0);
    return () => clearTimeout(timer);
  }, [load]);

  return (
    <section className="owner-console-section" aria-labelledby="owner-audit-heading">
      <div className="owner-console-section-heading">
        <div>
          <h2 id="owner-audit-heading">Owner audit history</h2>
          <p>Newest 100 recorded owner actions. Entries are read-only and include the recorded reason.</p>
        </div>
        <button className="sites-secondary-button" type="button" onClick={() => void load()} disabled={loading}>
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </div>
      {error ? <p className="billing-notice" role="alert">{error}</p> : null}
      {loading ? <p role="status">Loading owner audit history…</p> : entries.length ? (
        <div className="owner-refund-list">
          {entries.map((entry) => (
            <article className="owner-refund-card" key={entry.id}>
              <div className="owner-refund-card-head">
                <div><strong>{entry.action.replaceAll("_", " ")}</strong><span>{entry.target_type} · {entry.target_id}</span></div>
                <span>{new Date(entry.created_at).toLocaleString()}</span>
              </div>
              <p>{entry.reason}</p>
              <p><small>Actor: {entry.actor_id} · Audit ID: {entry.id}</small></p>
            </article>
          ))}
        </div>
      ) : <p>No owner actions have been recorded yet.</p>}
    </section>
  );
}
