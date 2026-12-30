"use client";
import { instant } from "@/features/templates/instant/model";

import Link from "next/link";
import { useEffect, useState } from "react";
import { RefreshCw, Search, ArrowUpRight, ArrowRight } from "lucide-react";
import { OwnerRefundConsole } from "@/features/billing/owner-refund-console";
import { OwnerPricingConsole } from "@/features/billing/owner-pricing-console";
import { OwnerOfferConsole } from "@/features/billing/owner-offer-console";
import { OwnerComplimentaryTrialConsole } from "@/features/billing/owner-complimentary-trial-console";
import { OwnerAuditLog } from "@/features/billing/owner-audit-log";
import { OwnerPaymentIncidentConsole } from "@/features/billing/owner-payment-incident-console";
import "./operations.css";

type Website = {
  id: string;
  customer: string;
  name: string;
  address: string;
  reference: string;
  email: string | null;
  template: string;
  access: string | null;
  ends: string | null;
  mode: string | null;
  days: number | null;
  deleting: boolean;
  published: boolean;
  held: boolean;
  scheduled: boolean;
  purchase: {
    reference: string;
    amount: number;
    status: string;
    created: string;
    payment: string | null;
    providerOrder: string | null;
    mode: string | null;
  } | null;
};
type Summary = {
  checked: string;
  websites: number;
  customers: number;
  paid: number;
  gross: number;
  expiring: number;
  payouts: number;
  refunds: number;
  attention: number;
  pending: number;
  plans: number;
  lastCheck: string | null;
  config: { mode: string; keys: boolean; webhook: boolean; cron: boolean };
  total: number;
  rows: Website[];
};
const tools = [
  "Overview",
  "Customers",
  "Payments",
  "Refunds",
  "Pricing",
  "Offers",
  "Free access",
  "Audit log",
  "Setup",
] as const;
type Tool = (typeof tools)[number];
const filters = {
  all: "All websites",
  attention: "Access issues",
  expiring: "Ending in 7 days",
  paid: "Live paid plans",
  trial: "Active trials",
  inactive: "Published without access",
};
type Filter = keyof typeof filters;
const date = (s: string) =>
  new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  }).format(new Date(s)) + " IST";
const templates: Record<string, string> = {
  ...Object.fromEntries(instant.map(d => [d.id, d.name])),
  tpl_biostudio_v1: "BioStudio",
  tpl_skillbridge_education_v1: "Education",
  tpl_rentanything_auto_v1: "RentAnything",
  tpl_gym_membership_manager_v1: "Gym Manager",
};

async function request(payload: object, signal?: AbortSignal) {
  const response = await fetch("/api/owner/operations", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    cache: "no-store",
    signal,
  });
  const result = await response.json();
  if (!response.ok)
    throw new Error(result.error || "Could not load owner records.");
  return result;
}

function PaymentCheck({ refresh }: { refresh: () => void }) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  async function run() {
    if (
      busy ||
      !window.confirm(
        "Check up to 50 due Live attempts with Razorpay? Verified captures may activate access and publish the purchased site. No new charges will be made.",
      )
    )
      return;
    setBusy(true);
    setNotice("");
    try {
      const r = await request({
        action: "reconcile",
        confirm: "check-live-orders",
      });
      setNotice(
        [
          r.scanned + " checked",
          r.reconciled + " confirmed",
          r.unchanged + " unchanged",
          r.manualReviewRequired + " need review",
          r.deferred + " deferred",
        ].join(" · "),
      );
      refresh();
    } catch {
      setNotice(
        "Check incomplete. Refresh the dashboard and verify the payment in Razorpay before taking further action.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="op-box">
      <h2>Check Live payments</h2>
      <p>
        Use this when a customer paid but access is missing. Only orders due for
        a check are included. No refunds or new charges are issued.
      </p>
      <button className="op-primary" disabled={busy} onClick={run}>
        {busy ? "Checking…" : "Check due payments"}
      </button>
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}

export function Operations() {
  const [tool, setTool] = useState<Tool>("Overview");
  const [input, setInput] = useState("");
  const [query, setQuery] = useState<{
    search: string;
    filter: Filter;
    page: number;
  }>({ search: "", filter: "all", page: 0 });
  const [data, setData] = useState<Summary | null>(null);
  const [target, setTarget] = useState<Website | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision((v) => v + 1);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setBusy(true);
      setError("");
      try {
        const next = await request(
          { action: "overview", ...query },
          controller.signal,
        );
        if (!controller.signal.aborted) setData(next);
      } catch (e) {
        if (!controller.signal.aborted) {
          setError(e instanceof Error ? e.message : "Unable to load records.");
          setData(null);
        }
      } finally {
        if (!controller.signal.aborted) setBusy(false);
      }
    }, 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, revision]);
  function open(next: Tool, site: Website | null = null) {
    setTarget(site);
    setTool(next);
    window.scrollTo(0, 0);
  }
  function find(filter: Filter, search = "", page = 0) {
    setBusy(true);
    setInput(search);
    setQuery({ filter, search, page });
    open("Customers");
  }
  return (
    <div className="op">
      <nav aria-label="Owner tools">
        {tools.map((t) => (
          <button
            key={t}
            aria-current={tool === t ? "page" : undefined}
            onClick={() => {
              if (tool !== t) open(t);
            }}
          >
            {t}
          </button>
        ))}
        <Link href="/dashboard/owner/affiliates" prefetch={false}>
          Affiliates <ArrowUpRight size={15} />
        </Link>
      </nav>
      <div className="op-between">
        <small>
          {busy
            ? "Updating…"
            : data
              ? "Updated " + date(data.checked)
              : "Summary unavailable"}
        </small>
        <button onClick={refresh} disabled={busy}>
          <RefreshCw size={14} />
          Refresh
        </button>
      </div>
      {error && (
        <p role="alert" className="op-box">
          {error}
        </p>
      )}
      {tool === "Overview" && data && (
        <>
          <div className="op-stats">
            <div>
              <span>Live sales this month</span>
              <strong>
                {new Intl.NumberFormat("en-IN", {
                  style: "currency",
                  currency: "INR",
                  maximumFractionDigits: 2,
                }).format(data.gross / 100)}
              </strong>
              <small>Before fees, refunds and payouts</small>
            </div>
            <button onClick={() => find("all")}>
              <span>Customers with sites</span>
              <strong>{data.customers}</strong>
              <small>{data.websites} websites</small>
            </button>
            <button onClick={() => find("paid")}>
              <span>Live paid plans</span>
              <strong>{data.paid}</strong>
              <small>Current website access</small>
            </button>
          </div>
          <div className="op-columns">
            <section className="op-box op-inbox">
              <h2>Today’s tasks</h2>
              <button onClick={() => find("attention")}>
                Access issues <b>{data.attention}</b>
                <ArrowRight />
              </button>
              <button onClick={() => open("Payments")}>
                Unconfirmed Live attempts over 15 min <b>{data.pending}</b>
                <ArrowRight />
              </button>
              <button onClick={() => open("Refunds")}>
                Refunds to review or complete <b>{data.refunds}</b>
                <ArrowRight />
              </button>
              <Link href="/dashboard/owner/affiliates" prefetch={false}>
                Review affiliate payouts <b>{data.payouts}</b>
                <ArrowUpRight />
              </Link>
              <button onClick={() => find("expiring")}>
                Access ending within 7 days <b>{data.expiring}</b>
                <ArrowRight />
              </button>
            </section>
            <section className="op-box">
              <h2>Customer support</h2>
              <p>
                Find a website, check its access dates or prepare a personal
                offer.
              </p>
              <button className="op-primary" onClick={() => find("all")}>
                <Search size={16} />
                Find a customer
              </button>
              <hr />
              <h2>Payment setup</h2>
              <p>
                Razorpay · {data.config.mode.toUpperCase()} mode
                <br />
                {data.plans} active ClassLink prices
              </p>
              <button onClick={() => open("Setup")}>
                Check configuration <ArrowRight size={16} />
              </button>
            </section>
          </div>
        </>
      )}
      {tool === "Customers" && (
        <section className="op-box">
          <h2>Customers &amp; websites</h2>
          <p>
            Search by website name, exact email, site ID, user ID, order or
            payment reference.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              find(query.filter, input.trim());
            }}
          >
            <input
              aria-label="Customer or website"
              placeholder="Email, website or reference"
              maxLength={254}
              type="search"
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
            <select
              aria-label="Website filter"
              value={query.filter}
              onChange={(e) => find(e.target.value as Filter, input.trim())}
            >
              {Object.entries(filters).map(([k, label]) => (
                <option value={k} key={k}>
                  {label}
                </option>
              ))}
            </select>
            <button className="op-primary" type="submit">
              Search
            </button>
            <button type="button" onClick={() => find("all")}>
              Reset
            </button>
          </form>
          {!busy && data && (
            <>
              <p role="status">{data.total} matching websites</p>
              {data.rows.map((s) => (
                <article key={s.id}>
                  <div>
                    <strong>{s.name}</strong>
                    <p>{s.email || "Email unavailable"}</p>
                    <small>
                      {s.template === "tpl_skillbridge_education_v1" &&
                      s.address?.startsWith("classlink-")
                        ? "ClassLink"
                        : (templates[s.template] ?? s.template)}{" "}
                      · {s.reference}
                    </small>
                    {s.purchase && (
                      <details>
                        <summary>
                          Order · ₹{s.purchase.amount} · {s.purchase.status}
                        </summary>
                        <p>
                          {date(s.purchase.created)} ·{" "}
                          {s.purchase.mode || "mode unknown"}
                        </p>
                        <small>
                          Latest or matching order
                          <br />
                          {s.purchase.reference}
                        </small>
                        {s.purchase.providerOrder && (
                          <p>{s.purchase.providerOrder}</p>
                        )}
                        {s.purchase.payment && <p>{s.purchase.payment}</p>}
                      </details>
                    )}
                  </div>
                  <div>
                    <strong>
                      {s.deleting
                        ? "Deletion pending"
                        : s.published
                          ? "Published version"
                          : "Draft"}
                    </strong>
                    <p>
                      {s.access === "payment"
                        ? "Paid · " +
                          (s.mode ?? "unverified mode") +
                          (s.days ? " · " + s.days + " days" : "")
                        : s.access?.replaceAll("_", " ") || "No current access"}
                    </p>
                    {s.ends && <small>Ends {date(s.ends)}</small>}
                    {s.scheduled && <p>Future access scheduled</p>}
                    {s.held && (
                      <p>Payment hold · Verify before changing access.</p>
                    )}
                    {!s.published && s.access === "payment" && (
                      <p>
                        Paid draft · Ask the customer to publish saved changes.
                        Do not charge again.
                      </p>
                    )}
                  </div>
                  <div className="op-actions">
                    {s.published && s.access && !s.deleting && (
                      <a
                        href={"/s/" + encodeURIComponent(s.address || s.id)}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Check site ↗
                      </a>
                    )}
                    {!s.deleting && !s.held && (
                      <>
                        {[
                          "tpl_biostudio_v1",
                          "tpl_skillbridge_education_v1",
                          "tpl_rentanything_auto_v1",
                        ].includes(s.template) && (
                          <button onClick={() => open("Offers", s)}>
                            Offer
                          </button>
                        )}
                        {!s.access && !s.scheduled && (
                          <button onClick={() => open("Free access", s)}>
                            Free access
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </article>
              ))}
              <div className="op-between">
                <button
                  disabled={!query.page}
                  onClick={() =>
                    find(query.filter, query.search, query.page - 1)
                  }
                >
                  Previous
                </button>
                <span>Page {query.page + 1}</span>
                <button
                  disabled={(query.page + 1) * 12 >= data.total}
                  onClick={() =>
                    find(query.filter, query.search, query.page + 1)
                  }
                >
                  Next
                </button>
              </div>
            </>
          )}
        </section>
      )}
      {target && (
        <section className="op-box">
          <strong>{target.name}</strong>
          <p>
            {target.email} · {target.reference}
          </p>
          <button onClick={() => find(query.filter, query.search, query.page)}>
            Back to results
          </button>
        </section>
      )}
      {tool === "Offers" && (
        <OwnerOfferConsole key={target?.id} target={target ?? undefined} />
      )}
      {tool === "Free access" && (
        <OwnerComplimentaryTrialConsole
          key={target?.id}
          target={target ?? undefined}
        />
      )}
      {tool === "Pricing" && <OwnerPricingConsole />}
      {tool === "Refunds" && <OwnerRefundConsole />}
      {tool === "Audit log" && <OwnerAuditLog />}
      {tool === "Payments" && (
        <>
          {data?.config.keys && data.config.mode === "live" && (
            <PaymentCheck refresh={refresh} />
          )}
          <OwnerPaymentIncidentConsole />
        </>
      )}
      {tool === "Setup" && data && (
        <section className="op-box">
          <h2>Service checks</h2>
          <p>
            These checks confirm configuration only. They cannot confirm
            provider connectivity, delivery or a successful payment.
          </p>
          {Object.entries({
            ["Razorpay keys · " + data.config.mode]: data.config.keys,
            "Webhook secret": data.config.webhook,
            "Scheduled check secret": data.config.cron,
            "ClassLink pricing": data.plans > 0,
          }).map(([k, v]) => (
            <div className="op-check" key={k}>
              {k}
              <strong>{v ? "Configured" : "Check setup"}</strong>
            </div>
          ))}
          <p>
            Last payment attempt checked ·{" "}
            {data.lastCheck ? date(data.lastCheck) : "No checks recorded"}
          </p>
          <p>
            Check your host’s scheduler separately. A saved secret does not
            start a schedule.
          </p>
          <h2>Daily routine</h2>
          <ol>
            <li>
              Review holds and payments before granting access. An abandoned
              checkout can also appear as unconfirmed.
            </li>
            <li>
              Process approved refunds with the provider. Record the reference
              only after success.
            </li>
            <li>
              Review affiliate requests and upcoming expiries. No reminders or
              transfers are sent automatically.
            </li>
          </ol>
        </section>
      )}
    </div>
  );
}
