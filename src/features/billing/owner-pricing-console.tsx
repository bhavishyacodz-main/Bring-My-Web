"use client";
import "./owner-pricing.css";
import { formatIndiaTimestamp } from "@/features/designs/format-date";
import { instant } from "@/features/templates/instant/model";

import { useCallback, useEffect, useState } from "react";

type Plan = {
  template_id: string;
  display_name?: string;
  listing_status?: "published" | "private";
  listing_created_at?: string;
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
  const [tab, setTab] = useState<"published"|"private"|"base">("published");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState("");
  const category = (plan: Plan) => plan.listing_status ?? "base";
  const label = (plan: Plan) => plan.display_name ?? names[plan.template_id] ?? plan.template_id;
  const groups = new Map<string, Plan[]>();
  for (const plan of plans) {
    if (category(plan) !== tab || !label(plan).toLowerCase().includes(search.trim().toLowerCase())) continue;
    groups.set(plan.template_id,[...(groups.get(plan.template_id)??[]),plan]);
  }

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
      setEditing("");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Price update failed.");
    } finally { setBusy(""); }
  }

  return <section className="owner-console-section owner-pricing-centre" aria-labelledby="owner-pricing-heading">
    <div className="owner-console-section-heading">
      <div><h2 id="owner-pricing-heading">Pricing Centre</h2><p>Set the publishing price for each template. Existing orders keep their original price. <a href="/dashboard/owner/templates#bm-versions">Choose durations in Saved templates → Plans &amp; gallery</a></p></div>
      <button className="sites-secondary-button" type="button" onClick={() => void load()} disabled={loading||!!busy}>Refresh</button>
    </div>
    {error && <p className="billing-notice" role="alert">{error}</p>}
    {notice && <p className="billing-notice" role="status">{notice}</p>}
    <div className="op-tabs" role="group" aria-label="Pricing category">
      {([["published","Published"],["private","Private drafts"],["base","Base plans"]] as const).map(([id,title])=><button key={id} type="button" aria-pressed={tab===id} disabled={!!busy} onClick={()=>{setTab(id);setEditing("");setSearch("");}}>{title}<small>{new Set(plans.filter(p=>category(p)===id).map(p=>p.template_id)).size}</small></button>)}
    </div>
    <label className="op-search">Find a template<input type="search" placeholder="Search template name" value={search} onChange={e=>setSearch(e.target.value)}/></label>
    {tab==="base"&&<p className="op-note">Base plans are the defaults for templates without their own price. They also apply to native sites.</p>}
    {tab==="private"&&<p className="op-note">Draft prices apply only if that saved version is published. Each version has its own settings.</p>}
    {loading ? <p role="status">Loading pricing catalogue…</p> : groups.size===0 ? <p className="op-empty">No matching {tab==="base"?"base plans":"templates"}. {tab==="published"?"Publish a template in Template Studio to price it here.":""}</p> : <div className="op-groups">
      {[...groups.entries()].map(([id,items])=><article className="op-group" key={id}>
        <header><div><h3>{label(items[0])}</h3><p>{items[0].listing_created_at&&tab==="private"?formatIndiaTimestamp(items[0].listing_created_at):items.length+" publishing "+(items.length===1?"plan":"plans")}</p></div><span className="op-tag">{tab==="published"?"In gallery":tab==="private"?"Private":"Default"}</span></header>
        {items.map(plan=>{
          const key=plan.template_id+":"+plan.duration_days;
          const open=editing===key;
          const valid=Number.isSafeInteger(Number(prices[key]))&&Number(prices[key])>=1&&Number(prices[key])<=10000000&&Number(prices[key])!==plan.price_inr&&(reasons[key]??"").trim().length>=10;
          return <div className="op-plan" key={key}>
            <div className="op-plan-row"><div><strong>{plan.duration_days} days</strong><small>{plan.storage_mb} MB storage · {plan.is_active?"Active":"Disabled"}</small></div><div className="op-price"><small>Current price</small><strong>{money(plan.price_inr)}</strong></div><button type="button" className="sites-secondary-button" disabled={!!busy||!plan.is_active} aria-expanded={open} onClick={()=>{setEditing(open?"":key);setPrices(current=>({...current,[key]:String(plan.price_inr)}));setReasons(current=>({...current,[key]:""}));}}>{open?"Cancel":"Edit price"}</button></div>
            {open&&<form className="op-edit" onSubmit={e=>{e.preventDefault();if(valid)void save(plan);}}><label>New price (₹)<input inputMode="numeric" type="number" min="1" max="10000000" step="1" required value={prices[key]??String(plan.price_inr)} onChange={e=>setPrices(current=>({...current,[key]:e.target.value}))}/></label><label>Reason for change<textarea rows={2} required minLength={10} maxLength={1000} value={reasons[key]??""} onChange={e=>setReasons(current=>({...current,[key]:e.target.value}))} placeholder="e.g. Updated launch pricing"/></label><button className="sites-primary-button" disabled={!!busy||!valid} type="submit">{busy===key?"Saving…":"Save price"}</button></form>}
          </div>;
        })}
      </article>)}
    </div>}
    <details className="op-history"><summary>Base plan price history ({versions.length})</summary>
      {versions.length?versions.slice(0,30).map(version=><article key={version.id}><strong>{names[version.template_id]??version.template_id} · {version.duration_days} days · v{version.version_number}</strong><p>{money(Number(version.snapshot.price_inr??0))} · {version.change_reason}</p><small>{formatIndiaTimestamp(version.created_at)}</small></article>):<p>No price versions available.</p>}
      <p className="op-note">Individual template changes are recorded in the owner audit log.</p>
    </details>
  </section>;
}
