"use client";
import { instant } from "@/features/templates/instant/model";

import { useCallback, useEffect, useState } from "react";

type Plan = {
  template_id: string;
  display_name?: string;
  duration_days: number;
  price_inr: number;
  storage_mb: number;
  traffic_gb_per_30_days: number;
  support_tier: "standard" | "priority";
  is_active: boolean;
};
type Version = {
  id: string;
  template_id: string;
  duration_days: number;
  version_number: number;
  snapshot: { price_inr?: number };
  change_reason: string;
  created_at: string;
};
type Payload = { plans?: Plan[]; versions?: Version[]; error?: string };

const names: Record<string, string> = {
  ...Object.fromEntries(instant.map(d=>[d.id,d.name])),
  tpl_biostudio_v1: "BioStudio · Essential",
  tpl_skillbridge_education_v1: "ClassLink · Education",
  tpl_rentanything_auto_v1: "RentAnything · Business Pro",
};
const money = (value: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value);

export function OwnerPricingConsole() {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [versions, setVersions] = useState<Version[]>([]);
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/owner/pricing", { cache: "no-store" });
      const result = await response.json() as Payload;
      if (!response.ok || !Array.isArray(result.plans) || !Array.isArray(result.versions)) {
        throw new Error(result.error ?? "Pricing catalogue could not be loaded.");
      }
      setPlans(result.plans);
      setVersions(result.versions);
      setPrices(Object.fromEntries(result.plans.map((plan) => [plan.template_id + ":" + plan.duration_days, String(plan.price_inr)])));
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Pricing catalogue could not be loaded.");
    } finally { setLoading(false); }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => { void load(); }, 0);
    return () => clearTimeout(timer);
  }, [load]);

  async function save(plan: Plan) {
    const key = plan.template_id + ":" + plan.duration_days;
    const priceInr = Number(prices[key]);
    const reason = (reasons[key] ?? "").trim();
    if (!Number.isSafeInteger(priceInr) || priceInr < 1 || priceInr > 10000000 || reason.length < 10) {
      setError("Enter a valid whole-rupee price and a reason of at least 10 characters.");
      return;
    }
    setBusy(key); setError(""); setNotice("");
    try {
      const response = await fetch("/api/owner/pricing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ templateId: plan.template_id, durationDays: plan.duration_days, priceInr, reason }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Price update failed.");
      setNotice((plan.display_name??names[plan.template_id]??plan.template_id) + " · " + plan.duration_days + " days updated. The change was recorded in the owner audit log.");
      setReasons((current) => ({ ...current, [key]: "" }));
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Price update failed.");
    } finally { setBusy(""); }
  }

  return <section className="owner-console-section" aria-labelledby="owner-pricing-heading">
    <div className="owner-console-section-heading">
      <div><h2 id="owner-pricing-heading">Pricing Centre</h2><p>Price changes affect new orders only. Existing paid orders and publishing entitlements keep their purchased snapshots.</p></div>
      <button className="sites-secondary-button" type="button" onClick={() => void load()} disabled={loading}>Refresh</button>
    </div>
    {error ? <p className="billing-notice" role="alert">{error}</p> : null}
    {notice ? <p className="billing-notice" role="status">{notice}</p> : null}
    {loading ? <p>Loading pricing catalogue…</p> : <div className="owner-refund-list">
      {plans.map((plan) => {
        const key = plan.template_id + ":" + plan.duration_days;
        return <article className="owner-refund-card" key={key}>
          <div className="owner-refund-card-head">
            <div><strong>{plan.display_name ?? names[plan.template_id] ?? plan.template_id}</strong><span>{plan.duration_days} days · {plan.storage_mb} MB · {plan.traffic_gb_per_30_days} GB / 30 days</span></div>
            <span className={plan.is_active ? "billing-status billing-status--completed" : "billing-status billing-status--rejected"}>{plan.is_active ? "Active" : "Disabled"}</span>
          </div>
          <p>Current price: <strong>{money(plan.price_inr)}</strong> · {plan.support_tier} support</p>
          <div className="owner-refund-actions">
            <label>New price (₹)<input inputMode="numeric" type="number" min="1" max="10000000" step="1" value={prices[key] ?? String(plan.price_inr)} onChange={(event) => setPrices((current) => ({ ...current, [key]: event.target.value }))} /></label>
            <label>Reason for change<textarea value={reasons[key] ?? ""} maxLength={1000} onChange={(event) => setReasons((current) => ({ ...current, [key]: event.target.value }))} placeholder="Explain why this price is changing (minimum 10 characters)." /></label>
            <button className="sites-primary-button" type="button" disabled={busy === key || Number(prices[key]) === plan.price_inr || (reasons[key] ?? "").trim().length < 10} onClick={() => void save(plan)}>{busy === key ? "Saving…" : "Save new price"}</button>
          </div>
        </article>;
      })}
    </div>}
    <h3>Recent immutable price versions</h3>
    {versions.length ? <div className="owner-refund-list">{versions.slice(0, 30).map((version) => <article className="owner-refund-card" key={version.id}>
      <strong>{names[version.template_id] ?? version.template_id} · {version.duration_days} days · v{version.version_number}</strong>
      <p>{money(Number(version.snapshot.price_inr ?? 0))} · {version.change_reason}</p>
      <span>{new Date(version.created_at).toLocaleString()}</span>
    </article>)}</div> : <p>No price versions are available.</p>}
  </section>;
}
