"use client";

import Link from "next/link";
import {
  useEffect,
  useState,
  useRef,
  type ReactNode,
  type FormEvent,
} from "react";
import { createClient } from "@/lib/supabase/client";
import type { SiteDocument } from "../templates/template-types";
import {
  Vehicle,
  Panorama,
} from "../templates/packages/rent-anything-auto/v1/Vehicle";
import "../templates/packages/rent-anything-auto/v1/styles.css";
import "./desk.css";

type Car = { id: string; label: string; deposit: number; rate: number };
type Resource = Car & {
  active: boolean;
  kind: string;
  available_from: string;
  available_to: string;
};
type Catalogue = {
  cars: Car[];
  terms: string;
  self: boolean;
  chauffeur: boolean;
};
type Entry = { kind: string; reference: string; amount: number };
type Trip = {
  id: string;
  state: string;
  vehicle: string;
  contact: string;
  phone: string;
  mode: string;
  destination: string;
  terms: string;
  pickup: string;
  finish: string;
  deadline: string;
  driverName: string;
  reading: number;
  inspection: {km:number;fuel:number;notes:string}|null;
  handover: string;
  incident: string;
  fare: number;
  deposit: number;
  extra: number;
  entries: Entry[];
  mine: boolean;
  overdue: boolean; delayed:boolean;
};
type Desk = {
  owner: boolean; expired:boolean;
  settings: {
    paused: boolean;
    terms: string;
    expires: string;
    self_drive: boolean;
    chauffeur: boolean;
  };
  resources: Resource[];
  trips: Trip[];
  blocks: { resource: string; start: string; end: string; reason: string }[];
};
type Payload = Record<string, unknown>;
type Action = (action: string, data: Payload) => Promise<boolean>;
const money = (p: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 0,
  }).format(p / 100);
const date = (s: string) =>
  new Date(s).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  });
const instant = (s: string) => s + ":00+05:30";

function Form({
  send,
  action,
  label,
  children,
  values = {},
}: {
  send: Action;
  action: string;
  label: string;
  children?: ReactNode;
  values?: Payload;
}) {
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data: Payload = { ...values };
    new FormData(form).forEach((v, k) => {
      if (typeof v !== "string") return;
      if (["rate", "deposit", "amount", "fuel"].includes(k))
        data[k] = Math.round(Number(v) * 100);
      else if (["start", "end"].includes(k)) data[k] = instant(v);
      else data[k] = v.trim();
    });
    if (await send(action, data)) form.reset();
  }
  return (
    <form onSubmit={submit}>
      {children}
      <button className="ra-action">{label}</button>
    </form>
  );
}
function Cost({
  name,
  label,
  initial,
}: {
  name: string;
  label: string;
  initial?: number;
}) {
  return (
    <label>
      {label} (₹)
      <input
        required
        type="number"
        min={0}
        step=".01"
        name={name}
        defaultValue={initial}
      />
    </label>
  );
}
function Times() {
  return (
    <>
      <label>
        From · IST
        <input name="start" type="datetime-local" required />
      </label>
      <label>
        Until · IST
        <input name="end" type="datetime-local" required />
      </label>
    </>
  );
}
function Transfer() {
  return (
    <>
      <label>
        Test reference
        <input
          name="reference"
          required
          pattern="[A-Za-z0-9_-]{6,50}"
          placeholder="REF001"
        />
      </label>
      <Cost label="Amount" name="amount" />
    </>
  );
}
function Check({ children }: { children: ReactNode }) {
  return (
    <label>
      <input name="checked" type="checkbox" value="true" required /> {children}
    </label>
  );
}
function Reading() {
  return (
    <>
      <label>
        Odometer · km
        <input name="km" type="number" min="0" required />
      </label>
      <label>
        Condition and fuel notes
        <input required minLength={4} name="note" />
      </label>
    </>
  );
}

function Intake({
  catalogue: c,
  send,
  version,
  layout,
}: {
  catalogue: Catalogue;
  send: Action;
  version: number;
  layout: string;
}) {
  const [id, pick] = useState(c.cars[0]?.id);
  const [mode, choose] = useState(c.self ? "self" : "local");
  const [start, from] = useState(""),
    [end, to] = useState("");
  const car = c.cars.find((x) => x.id === id) ?? c.cars[0];
  const days = Math.ceil(
    (Date.parse(instant(end)) - Date.parse(instant(start))) / 86400000,
  );
  if (!car || (!c.self && !c.chauffeur))
    return <p>There are no available services yet.</p>;
  return (
    <>
      <div className={layout === "cards" ? "ra-cars" : "ra-list"}>
        {c.cars.map((v, i) => (
          <article className="ra-card" key={v.id}>
            <div className="ra-picture">
              <Vehicle compact={i % 2 === 1} />
            </div>
            <h3>{v.label}</h3>
            <p>
              {c.self
                ? money(v.rate) + " / 24 hours"
                : "Chauffeur quote on request"}
            </p>
            <button aria-pressed={car.id === v.id} onClick={() => pick(v.id)}>
              {car.id === v.id ? "✓ Selected" : "Choose " + v.label}
            </button>
          </article>
        ))}
      </div>
      <section className="ra-panel">
        <h3>Plan your trip · {car.label}</h3>
        <label>
          Trip type
          <select value={mode} onChange={(e) => choose(e.target.value)}>
            {c.self && <option value="self">Self-drive</option>}
            {c.chauffeur && (
              <>
                <option value="local">Local · 8 hours / 80 km</option>
                <option value="airport">Airport</option>
                <option value="outstation">Outstation</option>
              </>
            )}
          </select>
        </label>
        <div className="ra-pair">
          <label>
            Pickup · IST
            <input
              type="datetime-local"
              value={start}
              onChange={(e) => from(e.target.value)}
            />
          </label>
          <label>
            Return · IST
            <input
              type="datetime-local"
              value={end}
              onChange={(e) => to(e.target.value)}
            />
          </label>
        </div>
        <p>
          Allow at least 31 minutes before pickup. Requests do not reserve a
          car.
        </p>
        {days > 0 && days <= 30 ? (
          <>
            <strong>
              {mode === "self"
                ? money(days * car.rate) +
                  " fare + " +
                  money(car.deposit) +
                  " deposit · " +
                  days * 250 +
                  " km included, ₹8/km beyond"
                : "The operator will send a quote."}
            </strong>
            {mode === "local" && (
              <p>Extra distance ₹15/km · extra time ₹200 per started hour.</p>
            )}
            <p>{c.terms}</p>
            <Form
              send={send}
              action="request"
              values={{
                revision: version,
                mode,
                car: car.id,
                start: instant(start),
                end: instant(end),
              }}
              label="Request trip"
            >
              {mode !== "self" && (
                <label>
                  {mode === "airport"
                    ? "Airport, terminal and flight"
                    : mode === "local"
                      ? "Pickup and stops"
                      : "Route and destination"}
                  <input
                    name="destination"
                    minLength={2}
                    maxLength={160}
                    required
                  />
                </label>
              )}
              <label>
                Name
                <input name="contact" required minLength={2} maxLength={80} />
              </label>
              <label>
                Mobile number
                <input
                  name="phone"
                  type="tel"
                  required
                  pattern="[0-9]{10,15}"
                />
              </label>
            </Form>
          </>
        ) : (
          <p>Choose a valid trip of up to 30 days.</p>
        )}
      </section>
    </>
  );
}
function Fleet({ desk, send }: { desk: Desk; send: Action }) {
  const s = desk.settings;
  return (
    <>
      <section className="ra-panel">
        <div className="ra-small">Operations · IST</div>
        <h2>
          {s.paused
            ? "Intake paused"
            : desk.expired
              ? "Plan expired"
              : "Intake enabled"}
        </h2>
        <p>
          Approved until {date(s.expires)} ·{" "}
          {[s.self_drive ? "Self-drive" : "", s.chauffeur ? "Chauffeur" : ""]
            .filter(Boolean)
            .join(" + ") || "No services approved"}
        </p>
        <Form
          action="settings"
          label={s.paused ? "Resume requests" : "Pause requests"}
          values={{ paused: !s.paused, terms: s.terms }}
          send={send}
        />
        <details>
          <summary>Booking terms</summary>
          <p>Changes invalidate unpaid offers.</p>
          <Form
            action="settings"
            label="Update terms"
            send={send}
            values={{ paused: s.paused }}
          >
            <label>
              Rental and cancellation terms
              <input
                defaultValue={s.terms}
                name="terms"
                required
                minLength={10}
                maxLength={1500}
              />
            </label>
          </Form>
        </details>
      </section>
      <section className="ra-panel">
        <h2>Cars and drivers</h2>
        <details open={!desk.resources.length}>
          <summary>Add car or driver</summary>
          <Form action="resource" send={send} label="Add to fleet">
            <label>
              Type
              <select name="kind">
                <option value="car">Car</option>
                <option value="driver">Driver</option>
              </select>
            </label>
            <label>
              Display name
              <input name="label" required minLength={2} maxLength={80} />
            </label>
            <Times />
            <Cost name="rate" label="Daily rate · 0 for drivers" />
            <Cost name="deposit" label="Deposit" initial={0} />
          </Form>
        </details>
        {desk.resources
          .filter((r) => r.active)
          .map((r) => (
            <details key={r.id}>
              <summary>
                {r.label} ·{" "}
                {r.kind === "car" ? money(r.rate) + "/day" : "Driver"}
              </summary>
              <p>
                {date(r.available_from)} – {date(r.available_to)}
              </p>
              {r.kind === "car" && (
                <Form
                  action="rates"
                  values={{ resource: r.id }}
                  send={send}
                  label="Update future rates"
                >
                  <Cost name="rate" label="Daily rate" initial={r.rate / 100} />
                  <Cost
                    name="deposit"
                    label="Deposit"
                    initial={r.deposit / 100}
                  />
                </Form>
              )}
              <Form
                action="block"
                send={send}
                label="Block time"
                values={{ resource: r.id }}
              >
                <Times />
                <label>
                  Reason
                  <input
                    name="reason"
                    placeholder="Repair, offline booking or time off"
                    required
                  />
                </label>
              </Form>
              {desk.blocks
                .filter((b) => b.resource === r.id)
                .map((b) => (
                  <Form
                    key={b.start}
                    action="unblock"
                    label="Release block"
                    send={send}
                    values={{ resource: r.id, start: b.start }}
                  >
                    <p>
                      {b.reason} · {date(b.start)} – {date(b.end)}
                    </p>
                  </Form>
                ))}
              <Form
                action="retire"
                send={send}
                label="Retire"
                values={{ resource: r.id }}
              >
                <Check>Remove from active fleet</Check>
              </Form>
            </details>
          ))}
      </section>
    </>
  );
}

function TripCard({
  t,
  desk,
  send,
  operator,
}: {
  t: Trip;
  desk: Desk;
  send: Action;
  operator: boolean;
}) {
  const report = t.entries.find((e) => e.kind === "report"),
    credit = t.entries.find((e) => e.kind === "credit");
  const net =
    (credit?.amount ?? 0) - (t.state === "returned" ? t.fare + t.extra : 0);
  const form = (
    action: string,
    label: string,
    children?: ReactNode,
    values?: Payload,
  ) => (
    <Form
      send={send}
      action={action}
      label={label}
      values={{ trip: t.id, ...values }}
    >
      {children}
    </Form>
  );
  return (
    <article className="ra-panel">
      <div className="ra-small">
        {t.overdue ? "Overdue · " : t.delayed ? "Handover delayed · " : ""}
        {t.state} · {t.id.slice(0, 8)}
      </div>
      <h3>
        {t.vehicle} · {t.mode} {t.destination}
      </h3>
      <p>
        {date(t.pickup)} – {date(t.finish)} IST
      </p>
      {operator && (
        <p>
          {t.contact} · <a href={"tel:" + t.phone}>{t.phone}</a> {t.driverName}
        </p>
      )}
      <p>{t.terms}</p>
      <strong>
        {t.fare
          ? money(t.fare) + " fare + " + money(t.deposit) + " deposit"
          : "Quote pending"}
      </strong>
      {t.deadline && ["offered", "accepted", "review"].includes(t.state) && (
        <p>Deadline · {date(t.deadline)} IST</p>
      )}
      {t.entries.map((e) => (
        <p key={e.kind}>
          {e.kind} · {e.reference} · {money(e.amount)}
        </p>
      ))}
      {t.handover && (
        <p>
          Handover · {t.reading} km · {t.handover}
        </p>
      )}
      {t.incident && <p>Incident · {t.incident}</p>}
      {t.inspection && (
        <p>
          Inspection · {t.inspection.notes} · {t.inspection.km} km driven · Fuel {money(t.inspection.fuel)} · Other extras {money(t.extra-t.inspection.fuel)} · Total fare {money(t.fare+t.extra)}
        </p>
      )}
      {operator &&
        t.state === "requested" &&
        form(
          "offer",
          "Reserve and offer for 30 minutes",
          t.mode !== "self" && (
            <>
              <label>
                Driver
                <select required name="driver">
                  <option value="">Select a driver</option>
                  {desk.resources
                    .filter((r) => r.kind === "driver" && r.active)
                    .map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.label}
                      </option>
                    ))}
                </select>
              </label>
              <Cost label="Quoted fare" name="amount" />
            </>
          ),
        )}
      {t.mine &&
        t.state === "offered" &&
        form(
          "accept",
          "Accept terms and quote",
          <Check>I agree to the fare and rental terms</Check>,
          { terms: t.terms },
        )}
      {t.mine &&
        !report &&
        ["accepted", "expired"].includes(t.state) &&
        form(
          "report",
          t.state === "expired"
            ? "Report prior payment for review"
            : "Report test payment",
          <>
            <p>
              Test amount {money(t.fare + t.deposit)}. No money is transferred.
            </p>
            <Transfer />
          </>,
        )}
      {operator &&
        report &&
        !credit &&
        form(
          "verify",
          "Record verified test credit",
          <Check>I matched the amount and reference</Check>,
          { reference: report.reference, amount: report.amount },
        )}
      {(["requested", "offered", "accepted"].includes(t.state) ||
        (operator && t.state === "confirmed")) &&
        form("cancel", "Cancel trip", <Check>Confirm cancellation</Check>)}
      {operator &&
        t.state === "confirmed" &&
        form(
          "pickup",
          "Start trip",
          <>
            <Reading />
            <Check>Identity, eligibility and condition checked</Check>
          </>,
        )}
      {operator && t.state === "out" && (
        <>
          {t.mode === "self" &&
            form(
              "extend",
              "Extend rental",
              <label>
                New return time · IST
                <input type="datetime-local" name="end" required />
              </label>,
            )}
          {form(
            "incident",
            "Log incident",
            <label>
              Incident notes
              <input name="note" minLength={4} required />
            </label>,
          )}
          {form(
            "return",
            "Record return",
            <>
              <Reading />
              <Cost
                name="fuel"
                label="Fuel charge for self-drive"
                initial={0}
              />
            </>,
          )}
        </>
      )}
      {credit && ["expired", "cancelled", "returned"].includes(t.state) && (
        <>
          <b>
            {net > 0 ? "Refund due " : net < 0 ? "Balance due " : "Settled "}
            {money(Math.abs(net))}
          </b>
          {operator &&
            (net === 0
              ? form("settle", "Close trip")
              : form(
                  net > 0 ? "refund" : "balance",
                  "Record settlement",
                  <>
                    <Transfer />
                    <Check>Amount and settlement verified</Check>
                  </>,
                ))}
        </>
      )}
      <button onClick={e=>{
 const card=e.currentTarget.closest("article")
 card?.classList.add("printing")
 try{ window.print() }finally{card?.classList.remove("printing")}
}}>Print statement</button>
    </article>
  );
}

export default function RentalDesk({
  site,
  content,
  version,
  owner = false,
}: {
  site: string;
  content: SiteDocument;
  version?: number;
  owner?: boolean;
}) {
  const [desk, setDesk] = useState<Desk>(),
    [catalogue, setCatalogue] = useState<Catalogue | null>(),
    [notice, notify] = useState("Loading…"),
    [pending, busy] = useState(false);
  const lock = useRef(false),
    retry = useRef<{ body: string; token: string } | null>(null);
  const [tab, choose] = useState(owner ? "Trips" : "Book");
  const brand = content.sections.find((s) => s.type === "identity")?.props;
  useEffect(() => {
    let active = true;
    async function load() {
      const client = createClient();
      if (!owner) {
        const { data, error } = await client.rpc("rental_catalogue", {
          p_site: site,
          p_version: version,
        });
        if (error) throw error;
        if (active) setCatalogue(data);
      }
      const {
        data: { user },
      } = await client.auth.getUser();
      if (!active) return;
      if (!user) {
        notify("Sign in to request a trip and view your bookings.");
        return;
      }
      const { data, error } = await client.rpc("rental_desk", {
        p_site: site,
        p_action: "read",
      });
      if (error) throw error;
      if (active) {
        setDesk(data);
        notify("");
      }
    }
    load().catch(() => {
      if (active)
        notify(
          "Rental service unavailable. Refresh to retry or check operator approval.",
        );
    });
    return () => {
      active = false;
    };
  }, [site, owner, version]);
  const send: Action = async (action, data) => {
    if (lock.current || !desk) return false;
    lock.current = true;
    busy(true);
    notify("Saving…");
    const body = JSON.stringify([action, data]);
    if (retry.current?.body !== body)
      retry.current = { body, token: crypto.randomUUID() };
    try {
      const { data: result, error } = await createClient().rpc("rental_desk", {
        p_site: site,
        p_action: action,
        p_data: { ...data, token: retry.current.token },
      });
      if (error) {
        notify(
          error.code === "23P01"
            ? "That time is taken. Choose another vehicle, driver or time."
            : error.code === "P0001"
              ? error.message
              : error.code === "23505"
                ? "Name or reference already used. Check your records."
                : "Unable to save. Refresh and check your inputs.",
        );
        return false;
      }
      retry.current = null;
      setDesk(result);
      notify(action === "read" ? "Up to date" : "Saved");
      if (action === "request") choose("Trips");
      if (action === "read" && !owner) {
        const fresh=await createClient().rpc("rental_catalogue",{p_site:site,p_version:version})
        if (!fresh.error) setCatalogue(fresh.data)
      }
      return true;
    } catch {
      notify("Connection lost. Retry the same action to check it safely.");
      return false;
    } finally {
      lock.current = false;
      busy(false);
    }
  };
  const operator = owner && desk?.owner === true;
  return (
    <div className="ra ra-desk" data-palette={String(brand?.palette)}>
      <div className="ra-shell">
        <div className="ra-demo">
          PRIVATE PILOT · Synthetic bookings only · No real payments
        </div>
        <div className="ra-nav">
          <h2>{owner ? "Fleet Studio" : String(brand?.businessName)}</h2>
          <nav>
            {[owner ? "Fleet" : "Book", "Trips"].map((name) => (
              <button
                key={name}
                aria-pressed={name === tab}
                onClick={() => choose(name)}
              >
                {name}
              </button>
            ))}
            {desk && (
              <button disabled={pending} onClick={() => send("read", {})}>
                Refresh
              </button>
            )}
          </nav>
        </div>
        <div role="status">
          {notice} {!desk && <Link href="/login">Sign in</Link>}
        </div>
        <fieldset disabled={pending}>
          {operator && tab === "Fleet" && desk && (
            <Fleet desk={desk} send={send} />
          )}
          {tab === "Book" &&
            content.sections
              .filter((s) => s.enabled)
              .map(({ id, type, props: p }) => {
                if (type === "hero")
                  return (
                    <section
                      className={"ra-hero ra-" + p.layoutVariant}
                      key={id}
                    >
                      <Panorama />
                      <Vehicle />
                      <div className="ra-story">
                        <div className="ra-small">{String(brand?.city)}</div>
                        <h2>{String(p.headline)}</h2>
                        <p>{String(p.subtitle)}</p>
                      </div>
                    </section>
                  );
                if (type === "guide")
                  return (
                    <details className="ra-panel" key={id}>
                      <summary>{String(p.heading)}</summary>
                      {String(p.instructions)}
                    </details>
                  );
                if (type !== "fleet") return null;
                return (
                  <section key={id}>
                    <h2>{String(p.heading)}</h2>
                    <p>Pickup · {String(p.pickupPoint)}</p>
                    {catalogue && version ? (
                      <fieldset disabled={!desk}>
                        <Intake
                          catalogue={catalogue}
                          send={send}
                          version={version}
                          layout={String(p.layoutVariant)}
                        />
                      </fieldset>
                    ) : catalogue === null ? (
                      <p>New bookings are paused.</p>
                    ) : null}
                  </section>
                );
              })}
          {tab === "Trips" && desk && (
            <>
              <h2>{operator ? "Trip queue" : "My trips"}</h2>
              {!desk.trips.length && <p>No trips yet.</p>}
              {desk.trips
                .filter(t=>operator || t.mine)
                .slice()
                .sort((a, b) => a.pickup.localeCompare(b.pickup))
                .map((t) => (
                  <TripCard
                    key={t.id}
                    desk={desk}
                    t={t}
                    send={send}
                    operator={operator}
                  />
                ))}
            </>
          )}
        </fieldset>
      </div>
    </div>
  );
}
