"use client";
import { useReducer, useRef, useState, type Dispatch } from "react";
import type { SiteDocument } from "../../../template-types";
import {
  alternative,
  availability,
  driver,
  estimate,
  fresh,
  instant,
  modelIds,
  models,
  money,
  reduce,
  sample,
  schedule,
  services,
  settlement,
  stamp,
  valid,
  type Action,
  type Booking,
  type Desk,
  type Search,
} from "../../../../rentals/simulation";
import { Panorama, Vehicle } from "./Vehicle";
import "./styles.css";

type Tab = "Find a car" | "My trips" | "Fleet Studio";
const tabs: Tab[] = ["Find a car", "My trips", "Fleet Studio"];
type Props = { desk: Desk; dispatch: Dispatch<Action> };

function SearchPanel({
  desk,
  dispatch,
  search,
  setSearch,
  heading,
  pickup,
  layout,
  onRequest,
  sectionId,
  preview = false,
}: Props & {
  search: Search;
  setSearch: (s: Search) => void;
  heading: string;
  pickup: string;
  layout: string;
  onRequest: () => void;
  sectionId: string;
  preview?: boolean;
}) {
  const self = search.service === "Self-drive";
  const ready = valid(search, desk.clock);
  const days = ready ? estimate("creta", search).days : 0;
  const change = (p: Partial<Search>) => setSearch({ ...search, ...p });
  return (
    <>
      <div className="ra-search" id={sectionId} data-av-section-root data-av-section-id={sectionId} data-av-section-type="fleet">
        <div className="ra-row">
          <div className="ra-switch">
            {["Self-drive", "With driver"].map((label, i) => (
              <button
                key={label}
                aria-pressed={self === (i === 0)}
                onClick={() => change({ service: i === 0 ? "Self-drive" : "Local", destination: "" })}
              >
                {label}
              </button>
            ))}
          </div>
          <span className="ra-muted" data-av-path="props.pickupPoint">{pickup} · IST</span>
        </div>
        <div className="ra-pair">
          <label>
            Pickup
            <input
              type="datetime-local"
              value={search.from}
              onChange={(e) => change({ from: e.target.value })}
            />
          </label>
          <label>
            Return
            <input
              type="datetime-local"
              value={search.to}
              onChange={(e) => change({ to: e.target.value })}
            />
          </label>
          {!self && (
            <>
              <label>
                Trip type
                <select
                  value={search.service}
                  onChange={(e) => change({ service: e.target.value as Search["service"] })}
                >
                  {services.slice(1).map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
              <label>
                Destination
                <input
                  placeholder="e.g. Jabalpur Airport"
                  maxLength={80}
                  value={search.destination}
                  onChange={(e) => change({ destination: e.target.value })}
                />
              </label>
            </>
          )}
        </div>
        {!ready && (
          <p role="alert">
            Choose a pickup after {stamp(desk.clock)} and a later return, up to 31 days apart.
          </p>
        )}
        {!self && (
          <p>Enter your destination for a custom operator quote. Driver and car are reserved together.</p>
        )}
      </div>
      {preview && <p className="ra-footnote">Sample vehicles are shown in this private preview. Your published website uses your own fleet records.</p>}
      {ready && (
        <>
          <div className="ra-row ra-heading">
            <h2 data-av-path="props.heading">{heading}</h2>
            <span aria-live="polite">
              {self ? days + (days === 1 ? " day" : " days") + " · 24 h blocks" : "Operator quotes"}
            </span>
          </div>
          <div className={"ra-cars ra-" + layout}>
            {modelIds.map((model) => {
              const car = models[model],
                q = estimate(model, search);
              const { unit, reason } = availability(desk, model, search);
              const next = !unit && alternative(desk, model, search);
              return (
                <section key={model} className="ra-card">
                  <div className="ra-picture">
                    <span className="ra-tag">{car.category}</span>
                    <Vehicle compact={model === "swift"} />
                  </div>
                  <div className="ra-info">
                    <h3>{car.name}</h3>
                    <p>5 seats · {car.spec}</p>
                    {!unit ? (
                      <>
                        <p className="ra-warn">{reason}</p>
                        {next && (
                          <button className="ra-action" onClick={() => setSearch(next)}>
                            Try {stamp(instant(next.from))}
                          </button>
                        )}
                      </>
                    ) : (
                      <>
                        {self ? (
                          <>
                            <div className="ra-row">
                              <span>
                                {money(car.daily)} × {q.days}
                              </span>
                              <b>{money(q.rent)}</b>
                            </div>
                            <div className="ra-row">
                              <span>Refundable deposit</span>
                              <b>{money(q.deposit)}</b>
                            </div>
                            <div className="ra-row ra-total">
                              <span>After approval</span>
                              <strong aria-live="polite">{money(q.total)}</strong>
                            </div>
                            <p>{q.km} km included · ₹8 per extra km</p>
                          </>
                        ) : (
                          <p>Review the exact fare before accepting. No deposit in this demo.</p>
                        )}
                        <button
                          className="ra-action"
                          aria-label={self ? "Request " + car.name : "Get quote for " + car.name}
                          disabled={!self && !search.destination.trim()}
                          onClick={() => {
                            dispatch({ type: "request", model, search });
                            onRequest();
                          }}
                        >
                          {self ? "Request this car" : "Request a quote"} <span>→</span>
                        </button>
                      </>
                    )}
                  </div>
                </section>
              );
            })}
          </div>
          <p className="ra-footnote">
            No payment on request. Cancel free before reporting a payment.{" "}
            {self
              ? "Each started 24 hours counts as a day. Return with the same fuel level."
              : "Sample quote covers the driver, fuel and route. No extra charges."}
          </p>
        </>
      )}
    </>
  );
}

function ReturnPanel({ b, dispatch }: { b: Booking; dispatch: Dispatch<Action> }) {
  const [odo, setOdo] = useState("29300"),
    [fuel, setFuel] = useState("400");
  const km = Number(odo) - 28450,
    amount = Number(fuel) * 100;
  const ok =
    odo !== "" &&
    fuel !== "" &&
    Number.isSafeInteger(km) &&
    km >= 0 &&
    km <= 1000000 &&
    Number.isSafeInteger(amount) &&
    amount >= 0 &&
    amount <= 1000000;
  const info = ok ? settlement(b.deposit, estimate(b.model, b.search).km, km, amount) : null;
  return (
    <>
      <p>Pickup reading 28,450 km · {estimate(b.model, b.search).km} km included</p>
      <div className="ra-pair">
        <label>
          Return odometer (km)
          <input type="number" value={odo} min={28450} onChange={(e) => setOdo(e.target.value)} />
        </label>
        <label>
          Agreed fuel cost (₹)
          <input type="number" min={0} value={fuel} onChange={(e) => setFuel(e.target.value)} />
        </label>
      </div>
      {info ? (
        <p aria-live="polite">
          {km} km travelled · {money(info.distanceCharge)} extra distance ·{" "}
          {info.due ? money(info.due) + " due" : money(info.refund) + " to refund"}
        </p>
      ) : (
        <p role="alert">Check the odometer and fuel amount.</p>
      )}
      <button
        disabled={!ok}
        className="ra-action"
        onClick={() => dispatch({ type: "return", id: b.id, km, fuel: amount })}
      >
        Finish inspection
      </button>
    </>
  );
}
function Trip({ b, operator, dispatch }: { b: Booking; operator: boolean; dispatch: Dispatch<Action> }) {
  const [fare, setFare] = useState("2400");
  const [ready, setReady] = useState(false);
  const self = b.search.service === "Self-drive";
  const id = b.id;
  const info = b.returnInfo;
  return (
    <article className="ra-panel">
      <div className="ra-row">
        <span className="ra-small">
          R{id} · {b.search.service}
        </span>
        <b className="ra-tag">{b.stage}</b>
      </div>
      <h3>
        {models[b.model].name}
        {b.unit && operator ? " / " + b.unit : ""}
      </h3>
      <p>
        {stamp(instant(b.search.from))} → {stamp(instant(b.search.to))} IST
      </p>
      {!self && (
        <p>
          To {b.search.destination} · {b.unit ? driver : "Driver required"} · Fuel and route included
        </p>
      )}
      {b.fare !== undefined && (
        <div className="ra-row ra-total">
          <span>
            Fare {money(b.fare)} + deposit {money(b.deposit)}
          </span>
          <strong>{money(b.fare + b.deposit)}</strong>
        </div>
      )}
      {b.stage === "Requested" &&
        (operator ? (
          <>
            {!self && (
              <label>
                All-inclusive fare (₹)
                <input type="number" value={fare} onChange={(e) => setFare(e.target.value)} />
              </label>
            )}
            <button
              className="ra-action"
              onClick={() => dispatch({ type: "offer", id, fare: Number(fare) * 100 })}
            >
              Reserve &amp; send offer
            </button>
          </>
        ) : (
          <p>Waiting for the operator. Open Fleet Studio to review this request.</p>
        ))}
      {b.deadline && ["Offered", "Review"].includes(b.stage) && <p>Held until {stamp(b.deadline)} IST</p>}
      {b.stage === "Offered" &&
        (!operator ? (
          <button className="ra-action" onClick={() => dispatch({ type: "pay", id })}>
            Accept &amp; simulate payment
          </button>
        ) : (
          <p>Open My trips to accept this offer.</p>
        ))}
      {b.stage === "Review" &&
        (operator ? (
          <button className="ra-action" onClick={() => dispatch({ type: "verify", id })}>
            Verify sample receipt
          </button>
        ) : (
          <p>Payment under review. Please don’t pay again.</p>
        ))}
      {b.stage === "Expired" && (
        <p>
          {b.accepted
            ? "Late payment needs operator review. No car is reserved."
            : "Hold released. Request another time."}
        </p>
      )}
      {["Requested", "Offered"].includes(b.stage) && (
        <button className="ra-link" onClick={() => dispatch({ type: "cancel", id })}>
          Cancel request
        </button>
      )}
      {operator && b.stage === "Confirmed" && (
        <>
          <label className="ra-check">
            <input type="checkbox" checked={ready} onChange={(e) => setReady(e.target.checked)} />
            Eligibility, terms and vehicle checked
          </label>
          <button className="ra-action" disabled={!ready} onClick={() => dispatch({ type: "start", id })}>
            Simulate pickup
          </button>
        </>
      )}
      {operator &&
        b.stage === "On trip" &&
        (self ? (
          <ReturnPanel b={b} dispatch={dispatch} />
        ) : (
          <button className="ra-action" onClick={() => dispatch({ type: "return", id })}>
            Complete trip
          </button>
        ))}
      {info && (
        <>
          <p>
            {self
              ? "Extra km charge " + money(info.distanceCharge) + " · Fuel " + money(info.fuel)
              : "Fixed fare trip completed."}
          </p>
          <b>
            {info.due ? "Balance " + money(info.due) : "Refund " + money(info.refund)} ·{" "}
            {b.stage === "Closed" ? "settled" : "pending"}
          </b>
          {operator && b.stage === "Returned" && (
            <button className="ra-action" onClick={() => dispatch({ type: "close", id })}>
              Record sample settlement
            </button>
          )}
        </>
      )}
    </article>
  );
}
function Fleet({ desk, dispatch, search }: Props & { search: Search }) {
  const blocks = schedule(desk).sort((a, b) => a.start - b.start);
  const pending = desk.bookings.filter((b) => b.stage === "Requested" || b.stage === "Review").length;
  const held = desk.bookings.reduce(
    (n, b) =>
      n +
      (b.stage === "Returned"
        ? (b.returnInfo?.refund ?? 0)
        : ["Confirmed", "On trip"].includes(b.stage)
          ? b.deposit
          : 0),
    0,
  );
  return (
    <>
      <div className="ra-row ra-heading">
        <h2>Fleet Studio</h2>
        <button className="ra-link" onClick={() => dispatch({ type: "tick" })}>
          Advance 30 min
        </button>
      </div>
      <div className="ra-stats">
        <div>
          Needs review<strong>{pending}</strong>
        </div>
        <div>
          Deposits held<strong>{money(held)}</strong>
        </div>
        <div>
          On trip<strong>{desk.bookings.filter((b) => b.stage === "On trip").length}</strong>
        </div>
      </div>
      <details className="ra-panel" open>
        <summary>Resource schedule · IST</summary>
        {["Creta A", "Creta B", "Swift", driver].map((name) => (
          <div className="ra-resource" key={name}>
            <b>{name}</b>
            <div>
              {blocks
                .filter((b) => b.resource === name)
                .map((b, i) => (
                  <div key={i}>
                    {b.reason}
                    <small>
                      {stamp(b.start)} – {stamp(b.end)}
                    </small>
                  </div>
                ))}
              {!blocks.some((b) => b.resource === name) && "Free"}
            </div>
          </div>
        ))}
        <p>
          Includes a 1 h turnaround. Try a phone booking before approving a web request for the same time.
        </p>
        {valid(search, desk.clock) && (
          <p>
            Selected · {stamp(instant(search.from))} → {stamp(instant(search.to))} · {search.service}
          </p>
        )}
        <div className="ra-row">
          {modelIds.map((model) => (
            <button
              key={model}
              className="ra-link"
              disabled={!availability(desk, model, search).unit}
              onClick={() => dispatch({ type: "phone", model, search })}
            >
              Phone · {model === "creta" ? "Creta" : "Swift"}
            </button>
          ))}
          {!!desk.phone.length && (
            <button className="ra-link" onClick={() => dispatch({ type: "clearPhone" })}>
              Clear phone blocks
            </button>
          )}
        </div>
      </details>
    </>
  );
}

export default function RentalPreview({ document, preview = false }: { document: SiteDocument; preview?: boolean }) {
  const [desk, dispatch] = useReducer(reduce, undefined, fresh);
  const [search, setSearch] = useState(sample);
  const [tab, setTab] = useState<Tab>("Find a car");
  const navigation = useRef<HTMLElement>(null);
  function requested() {
    setTab("My trips");
    requestAnimationFrame(() =>
      navigation.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus(),
    );
  }
  const brand = document.sections.find((s) => s.type === "identity")?.props;
  const operator = !preview && tab === "Fleet Studio";
  return (
    <div className="ra" data-palette={String(brand?.palette)}>
      <div className="ra-shell">
        {!preview && <div className="ra-demo">
          <span>SIMULATION · {stamp(desk.clock)} IST</span>
          <button
            onClick={() => {
              dispatch({ type: "reset" });
              setTab("Find a car");
              setSearch(sample);
            }}
          >
            Reset demo
          </button>
        </div>}
        <div className="ra-nav">
          <div
            className="ra-logo"
            data-av-section-root
            data-av-section-id={document.sections.find((s) => s.type === "identity")?.id}
            data-av-section-type="identity"
          >
            {!preview && <svg aria-hidden="true" viewBox="0 0 32 32">
              <rect width="32" height="32" rx="10" fill="currentColor" />
              <path d="M6 23 14 9h5l-8 14zm9 0 6-11 6 11h-4l-2-4-2 4z" fill="white" />
            </svg>}
            <b data-av-path="props.businessName">{String(brand?.businessName)}</b>
          </div>
          <nav ref={navigation} aria-label="Rental demo">
            {tabs.filter((t) => !preview || t !== "Fleet Studio").map((t) => (
              <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
                {t}
              </button>
            ))}
          </nav>
        </div>
        {tab === "Find a car" ? (
          document.sections
            .filter((s) => s.enabled && s.type !== "identity")
            .map((s) => {
              const props = s.props;
              return (
                <div key={s.id} id={s.id} data-av-section-root data-av-section-id={s.id} data-av-section-type={s.type}>
                  {s.type === "hero" && (
                    <section className={"ra-hero ra-" + props.layoutVariant}>
                      <Panorama />
                      <Vehicle />
                      <div className="ra-story">
                        <div className="ra-small" id={document.sections.find((item) => item.type === "identity")?.id} data-av-section-root data-av-section-id={document.sections.find((item) => item.type === "identity")?.id} data-av-section-type="identity"><span data-av-path="props.city">{String(brand?.city)}</span> · Car rentals</div>
                        <h2 data-av-path="props.headline">{String(props.headline)}</h2>
                        <p data-av-path="props.subtitle">{String(props.subtitle)}</p>
                      </div>
                    </section>
                  )}
                  {s.type === "fleet" && (
                    <SearchPanel
                      desk={desk}
                      dispatch={dispatch}
                      search={search}
                      setSearch={setSearch}
                      pickup={String(props.pickupPoint)}
                      heading={String(props.heading)}
                      layout={String(props.layoutVariant)}
                      onRequest={requested}
                      sectionId={s.id}
                      preview={preview}
                    />
                  )}
                  {s.type === "guide" && (
                    <details className="ra-panel">
                      <summary data-av-path="props.heading">{String(props.heading)}</summary>
                      <p data-av-path="props.instructions">{String(props.instructions)}</p>
                    </details>
                  )}
                </div>
              );
            })
        ) : (
          <>
            {operator ? (
              <Fleet desk={desk} dispatch={dispatch} search={search} />
            ) : (
              <h2 className="ra-heading">My trips</h2>
            )}
            <div role="status" className="ra-message">
              {desk.message}
            </div>
            {desk.bookings.length === 0 ? (
              <div className="ra-panel">No requests yet. Choose a car in Find a car to begin.</div>
            ) : (
              desk.bookings.map((b) => <Trip key={b.id} b={b} dispatch={dispatch} operator={operator} />)
            )}
          </>
        )}
        <footer>Private demo · Fictional fleet · No real payments or messages</footer>
      </div>
    </div>
  );
}
