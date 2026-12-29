"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";

type Offer = {
  id: string; owner_id: string; site_id: string | null; template_id: string;
  discount_percent: number; fixed_price_inr: number | null; starts_at: string; expires_at: string;
  max_redemptions: number; redeemed_count: number; reserved_count: number; active: boolean; created_at: string;
};
const names: Record<string, string> = {
  tpl_biostudio_v1: "BioStudio", tpl_skillbridge_education_v1: "ClassLink · Education",
  tpl_rentanything_auto_v1: "RentAnything",
};
const money = (n: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);

export function normalizeOfferWindow(startsAt: string, expiresAt: string):
  | { ok: true; startsAt: string; expiresAt: string }
  | { ok: false; error: string } {
  const start = new Date(startsAt);
  const expiry = new Date(expiresAt);
  if (!startsAt || !expiresAt || !Number.isFinite(start.getTime()) || !Number.isFinite(expiry.getTime())) {
    return { ok: false, error: "Enter valid start and expiry dates for this offer." };
  }
  if (expiry.getTime() <= start.getTime()) {
    return { ok: false, error: "The offer expiry must be later than its start time." };
  }
  return { ok: true, startsAt: start.toISOString(), expiresAt: expiry.toISOString() };
}

export function OwnerOfferConsole({ target }: { target?: { customer: string; id: string; template: string } } = {}) {
  const [offers, setOffers] = useState<Offer[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [ownerId, setOwnerId] = useState(target?.customer ?? "");
  const [siteId, setSiteId] = useState(target?.id ?? "");
  const [templateId, setTemplateId] = useState(target?.template ?? "tpl_skillbridge_education_v1");
  const [kind, setKind] = useState<"fixed" | "percent">("fixed");
  const [value, setValue] = useState("99");
  const [startsAt, setStartsAt] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [maxRedemptions, setMaxRedemptions] = useState("1");
  const [reason, setReason] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/owner/offers", { cache: "no-store" });
      const result = await response.json() as { offers?: Offer[]; error?: string };
      if (!response.ok || !Array.isArray(result.offers)) throw new Error(result.error ?? "Offers could not be loaded.");
      setOffers(result.offers); setError("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Offers could not be loaded."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => { void load(); }, 0);
    return () => clearTimeout(timer);
  }, [load]);

  async function grant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const window = normalizeOfferWindow(startsAt, expiresAt);
    if (!window.ok) { setError(window.error); setNotice(""); return; }
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/owner/offers", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ownerId: ownerId.trim(), siteId: siteId.trim() || null, templateId, kind, value: Number(value), startsAt: window.startsAt, expiresAt: window.expiresAt, maxRedemptions: Number(maxRedemptions), reason }),
      });
      const result = await response.json() as { offerId?: string; error?: string };
      if (!response.ok || !result.offerId) throw new Error(result.error ?? "Offer grant failed.");
      setNotice("Offer granted and owner-audit record saved.");
      setReason(""); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Offer grant failed."); }
    finally { setBusy(false); }
  }

  return <section className="owner-console-section" aria-labelledby="owner-offers-heading">
    <div className="owner-console-section-heading"><div><h2 id="owner-offers-heading">Customer Offer Centre</h2><p>Grant a fixed checkout price or percentage discount. Every grant is owner-audited and redemption-limited.</p></div><button className="sites-secondary-button" type="button" onClick={() => void load()} disabled={loading}>Refresh</button></div>
    {error ? <p className="billing-notice" role="alert">{error}</p> : null}
    {notice ? <p className="billing-notice" role="status">{notice}</p> : null}
    <form className="owner-refund-card owner-refund-actions" onSubmit={grant}>
      <label>Customer user ID<input readOnly={!!target} required value={ownerId} onChange={(e) => setOwnerId(e.target.value)} placeholder="Supabase auth user UUID" /></label>
      <label>Website ID (optional)<input value={siteId} readOnly={!!target} onChange={(e) => setSiteId(e.target.value)} placeholder="Limit offer to one website" /></label>
      <label>Template<select disabled={!!target} value={templateId} onChange={(e) => setTemplateId(e.target.value)}>{Object.entries(names).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
      <label>Offer type<select value={kind} onChange={(e) => { const next = e.target.value as "fixed" | "percent"; setKind(next); setValue(next === "fixed" ? "99" : "10"); }}><option value="fixed">Fixed checkout price (₹)</option><option value="percent">Percentage discount (%)</option></select></label>
      <label>{kind === "fixed" ? "Checkout price (₹)" : "Discount (%)"}<input required type="number" min="1" max={kind === "fixed" ? "10000000" : "90"} step="1" value={value} onChange={(e) => setValue(e.target.value)} /></label>
      <label>Starts at<input required type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} /></label>
      <label>Expires at<input required type="datetime-local" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} /></label>
      <label>Maximum redemptions<input required type="number" min="1" max="10000" step="1" value={maxRedemptions} onChange={(e) => setMaxRedemptions(e.target.value)} /></label>
      <label>Reason (10–1,000 characters)<textarea required minLength={10} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
      <button className="sites-primary-button" type="submit" disabled={busy}>{busy ? "Granting…" : "Grant customer offer"}</button>
    </form>
    <h3>Recent customer offers</h3>
    {loading ? <p>Loading offers…</p> : offers.length ? <div className="owner-refund-list">{offers.map((offer) => <article className="owner-refund-card" key={offer.id}>
      <div className="owner-refund-card-head"><div><strong>{names[offer.template_id] ?? offer.template_id}</strong><span>{offer.fixed_price_inr !== null ? money(offer.fixed_price_inr) + " fixed price" : offer.discount_percent + "% discount"}</span></div><span className={offer.active ? "billing-status billing-status--completed" : "billing-status billing-status--rejected"}>{offer.active ? "Active" : "Disabled"}</span></div>
      <p>Customer: {offer.owner_id}{offer.site_id ? " · Website: " + offer.site_id : ""}</p>
      <p>Redemptions: {offer.redeemed_count} used · {offer.reserved_count} reserved · {offer.max_redemptions} maximum</p>
      <p>{new Date(offer.starts_at).toLocaleString()} — {new Date(offer.expires_at).toLocaleString()}</p>
      <p><small>Offer ID: {offer.id}</small></p>
    </article>)}</div> : <p>No customer offers have been granted.</p>}
  </section>;
}
