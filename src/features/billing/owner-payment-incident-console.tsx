"use client";

import { useCallback, useEffect, useState } from "react";

type Incident = {
  payment_id: string;
  attempt_id: string;
  billing_order_id: string;
  amount_paise: number;
  currency: string;
  disposition: "duplicate_capture" | "refund_review_required";
  created_at: string;
  order: {
    owner_id: string;
    site_id: string;
    status: string;
    amount_due_inr: number;
    currency: string;
  } | null;
  attempt: {
    razorpay_order_id: string;
    provider_mode: string;
    provider_status: string;
  } | null;
};

const money = (paise: number, currency: string) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: 2 }).format(paise / 100);
const date = (value: string) =>
  new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));

export function OwnerPaymentIncidentConsole() {
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/owner/payment-incidents", { cache: "no-store" });
      const result = await response.json() as { incidents?: Incident[]; error?: string };
      if (!response.ok || !Array.isArray(result.incidents)) {
        throw new Error(result.error ?? "Payment incidents could not be loaded.");
      }
      setIncidents(result.incidents);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Payment incidents could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => { void load(); }, 0);
    return () => clearTimeout(timer);
  }, [load]);

  return (
    <section className="owner-console-section" aria-labelledby="owner-payment-incidents-heading">
      <div className="owner-console-section-heading">
        <div>
          <h2 id="owner-payment-incidents-heading">Payment reconciliation incidents</h2>
          <p>Durable duplicate captures and refund-review records from the payment ledger. Review these in Razorpay before taking any manual action.</p>
        </div>
        <button className="sites-secondary-button" type="button" onClick={() => void load()} disabled={loading}>
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </div>
      {error ? <p className="billing-notice" role="alert">{error}</p> : null}
      {loading ? <p role="status">Loading payment incidents…</p> : incidents.length ? (
        <div className="owner-refund-list">
          {incidents.map((incident) => (
            <article className="owner-refund-card" key={incident.payment_id}>
              <div className="owner-refund-card-head">
                <div>
                  <strong>{incident.disposition === "duplicate_capture" ? "Duplicate capture" : "Refund review required"}</strong>
                  <span>{money(incident.amount_paise, incident.currency)} · {date(incident.created_at)}</span>
                </div>
                <span className="billing-status billing-status--pending">Manual review</span>
              </div>
              <p><b>Payment:</b> {incident.payment_id}</p>
              <p><b>Provider order:</b> {incident.attempt?.razorpay_order_id ?? "Attempt reference unavailable"} · {incident.attempt?.provider_mode ?? "Mode unknown"} mode</p>
              <p><b>Provider status:</b> {incident.attempt?.provider_status ?? "Unknown"}</p>
              <p><b>Billing order:</b> {incident.billing_order_id} · {incident.order?.status ?? "Order unavailable"}</p>
              <p><b>Customer:</b> {incident.order?.owner_id ?? "Account unavailable"}</p>
              <p><b>Website:</b> {incident.order?.site_id ?? "Website unavailable"}</p>
              <p><b>Ledger attempt:</b> {incident.attempt_id}</p>
            </article>
          ))}
        </div>
      ) : <p>No duplicate-capture or refund-review incidents are currently recorded in the payment ledger.</p>}
    </section>
  );
}
