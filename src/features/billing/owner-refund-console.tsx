"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Refund = {
  id: string;
  billing_order_id: string;
  owner_id: string;
  amount_inr: number;
  reason: string;
  mobile_number: string | null;
  refund_window_eligible: boolean;
  refund_window_reason: string | null;
  status: "pending" | "approved" | "rejected" | "completed";
  review_note: string | null;
  refund_reference: string | null;
  created_at: string;
  site_name_snapshot?: string;
  template_id?: string | null;
  duration_days?: number | null;
};

type RefundPage = { refunds?: Refund[]; nextOffset?: number | null; error?: string };

const money = (amount: number) => new Intl.NumberFormat("en-IN", {
  style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2,
}).format(amount);
const date = (value: string) => new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium", timeStyle: "short",
}).format(new Date(value));

export function OwnerRefundConsole() {
  const [refunds, setRefunds] = useState<Refund[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [references, setReferences] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const operationLock = useRef(false);
  const loadSequence = useRef(0);
  const loadController = useRef<AbortController | null>(null);
  const pageController = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    const sequence = ++loadSequence.current;
    loadController.current?.abort();
    pageController.current?.abort();
    const controller = new AbortController();
    loadController.current = controller;
    setLoading(true);
    setLoadingMore(false);
    try {
      const response = await fetch("/api/owner/refunds?offset=0", {
        cache: "no-store", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]),
      });
      const result = await response.json() as RefundPage;
      if (!response.ok || !Array.isArray(result.refunds)) {
        throw new Error(result.error ?? "Refund queue could not be loaded.");
      }
      if (sequence !== loadSequence.current || controller.signal.aborted) return;
      setRefunds(result.refunds);
      setNextOffset(typeof result.nextOffset === "number" ? result.nextOffset : null);
      setError("");
    } catch (cause) {
      if (sequence === loadSequence.current && !controller.signal.aborted) {
        setError(cause instanceof Error ? cause.message : "Refund queue could not be loaded.");
      }
    } finally {
      if (sequence === loadSequence.current) {
        setLoading(false);
        loadController.current = null;
      }
    }
  }, []);

  async function loadMore() {
    if (nextOffset === null || loading || loadingMore || busyId) return;
    const offset = nextOffset;
    const sequence = loadSequence.current;
    const controller = new AbortController();
    pageController.current?.abort();
    pageController.current = controller;
    setLoadingMore(true);
    setError("");
    try {
      const response = await fetch("/api/owner/refunds?offset=" + offset, {
        cache: "no-store", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]),
      });
      const result = await response.json() as RefundPage;
      if (!response.ok || !Array.isArray(result.refunds)) {
        throw new Error(result.error ?? "More refund requests could not be loaded.");
      }
      if (sequence !== loadSequence.current || controller.signal.aborted) return;
      setRefunds((current) => {
        const merged = new Map(current.map((refund) => [refund.id, refund]));
        for (const refund of result.refunds ?? []) merged.set(refund.id, refund);
        return [...merged.values()];
      });
      setNextOffset(typeof result.nextOffset === "number" ? result.nextOffset : null);
    } catch (cause) {
      if (sequence === loadSequence.current && !controller.signal.aborted) {
        setError(cause instanceof Error ? cause.message : "More refund requests could not be loaded.");
      }
    } finally {
      if (sequence === loadSequence.current) {
        setLoadingMore(false);
        pageController.current = null;
      }
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => { void load(); }, 0);
    return () => {
      clearTimeout(timer);
      loadController.current?.abort();
      pageController.current?.abort();
      loadSequence.current += 1;
    };
  }, [load]);

  async function review(refundId: string, decision: "approved" | "rejected") {
    if (operationLock.current || loading || loadingMore) return;
    operationLock.current = true;
    setBusyId(refundId);
    setMessage("");
    setError("");
    try {
      const response = await fetch("/api/owner/refunds/" + refundId + "/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, note: notes[refundId]?.trim() ?? "" }),
        signal: AbortSignal.timeout(15_000),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Refund review failed.");
      setMessage(decision === "approved"
        ? "Refund approved. Process it manually in the configured Razorpay mode before recording completion."
        : "Refund request rejected.");
      setNotes((current) => {
        const next = { ...current };
        delete next[refundId];
        return next;
      });
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Refund review failed.");
    } finally {
      setBusyId("");
      operationLock.current = false;
    }
  }

  async function complete(refundId: string) {
    const reference = references[refundId]?.trim() ?? "";
    if (reference.length < 4 || operationLock.current || loading || loadingMore) return;
    operationLock.current = true;
    setBusyId(refundId);
    setMessage("");
    setError("");
    try {
      const response = await fetch("/api/owner/refunds/" + refundId + "/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refundReference: reference }),
        signal: AbortSignal.timeout(15_000),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Refund completion failed.");
      setMessage("Refund completion was verified and recorded. Publishing access has been reconciled by the server.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Refund completion failed.");
    } finally {
      setBusyId("");
      operationLock.current = false;
    }
  }

  const controlsDisabled = loading || loadingMore || Boolean(busyId);

  return (
    <section className="owner-console-section">
      <div className="owner-console-section-heading">
        <div><h2>Refund requests</h2><p>Approved refunds must be processed in the payment provider before completion is recorded here.</p></div>
        <button className="sites-secondary-button" type="button" onClick={() => void load()} disabled={controlsDisabled}>Refresh</button>
      </div>
      {message ? <p className="billing-notice" role="status">{message}</p> : null}
      {error ? <p className="billing-notice" role="alert">{error}</p> : null}
      {loading ? <p role="status">Loading refund requests…</p> : error ? (
        <p>Refund queue unavailable. Retry to check the current requests.</p>
      ) : refunds.length ? (
        <div className="owner-refund-list">
          {refunds.map((refund) => (
            <article className="owner-refund-card" key={refund.id}>
              <div className="owner-refund-card-head">
                <div><strong>{money(refund.amount_inr)}</strong><span>Requested {date(refund.created_at)}</span></div>
                <span className={"billing-status billing-status--" + refund.status}>{refund.status}</span>
              </div>
              <p><b>Website:</b> {refund.site_name_snapshot ?? "Website identity unavailable"}{refund.template_id ? " · " + refund.template_id : ""}{refund.duration_days ? " · " + refund.duration_days + " days" : ""}</p>
              <p><b>Customer account:</b> {refund.owner_id}</p>
              <p><b>Refund contact:</b> {refund.mobile_number ?? "Not supplied on legacy request"}</p>
              <p><b>Three-day eligibility:</b> {refund.refund_window_eligible ? "Submitted within 72 hours" : "Late exception · owner discretion required"}{refund.refund_window_reason ? " · " + refund.refund_window_reason : ""}</p>
              <p><b>Order:</b> {refund.billing_order_id}</p>
              <p><b>Reason:</b> {refund.reason}</p>
              {refund.review_note ? <p><b>Review note:</b> {refund.review_note}</p> : null}
              {refund.status === "pending" ? (
                <div className="owner-refund-actions">
                  <label>Review note<textarea value={notes[refund.id] ?? ""} maxLength={1000} onChange={(event) => setNotes((current) => ({ ...current, [refund.id]: event.target.value }))} placeholder="Required for rejection or late approval (at least 10 characters)" /></label>
                  <button type="button" className="sites-primary-button" disabled={controlsDisabled || (!refund.refund_window_eligible && (notes[refund.id]?.trim().length ?? 0) < 10)} onClick={() => void review(refund.id, "approved")}>Approve</button>
                  <button type="button" className="sites-secondary-button" disabled={controlsDisabled || (notes[refund.id]?.trim().length ?? 0) < 10} onClick={() => void review(refund.id, "rejected")}>Reject</button>
                </div>
              ) : null}
              {refund.status === "approved" ? (
                <div className="owner-refund-actions">
                  <label>Provider refund reference<input value={references[refund.id] ?? ""} maxLength={200} onChange={(event) => setReferences((current) => ({ ...current, [refund.id]: event.target.value }))} placeholder="Enter Razorpay refund ID after manual processing" /></label>
                  <button type="button" className="sites-primary-button" disabled={controlsDisabled || (references[refund.id]?.trim().length ?? 0) < 4} onClick={() => void complete(refund.id)}>Record completed refund</button>
                </div>
              ) : null}
              {refund.status === "completed" && refund.refund_reference ? <p><b>Refund reference:</b> {refund.refund_reference}</p> : null}
            </article>
          ))}
        </div>
      ) : <p>No refund requests have been submitted.</p>}
      {nextOffset !== null ? <button className="sites-secondary-button" type="button" disabled={controlsDisabled} onClick={() => void loadMore()}>{loadingMore ? "Loading more…" : "Load more refund requests"}</button> : null}
    </section>
  );
}
