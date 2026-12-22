"use client";
import Link from "next/link";
import Image from "next/image";
import { useState, useEffect } from "react";
import MediaPicker from "@/features/templates/media-picker";
import { createClient } from "@/lib/supabase/client";
import {
  Dates,
  Num,
  fields,
  command,
  TripCard,
  money,
  stamp,
  useTask,
  setRentalResourcePhoto,
  setRentalResourceSpecs,
  type RecordTrip,
  type Resource,
  type Fields,
} from "./operations";
type Desk = {
  resources: Resource[];
  trips: RecordTrip[];
  calendar: { id: string; trip?: string; reason?: string; resource: string; start: string; end: string }[];
  self: boolean;
  driver: boolean;
  accepting: boolean;
  live: boolean;
  merchant: string | null;
  until: string;
};
type Act = (op: string, data: Fields) => void;
function ResourceForm({ siteId, item, kind, act }: { siteId: string; item?: Resource; kind: string; act: Act }) {
  const [photoAssetId, setPhotoAssetId] = useState(item?.photo_asset_id ?? "");
  const [photoAlt, setPhotoAlt] = useState(item?.photo_alt ?? "");
  return (
    <form
      className="ra-panel"
      onSubmit={(e) => {
        const d = fields(e);
        act("save", { ...d, kind, ...(item ? { id: item.id } : {}), self: !!d.self, driver: !!d.driver, photoAssetId, photoAlt });
      }}
    >
      <div className="ra-pair">
        <label>
          {kind === "Car" ? "Model and specification" : "Driver name"}
          <input required minLength={2} maxLength={80} name="label" defaultValue={item?.label} />
        </label>
        <label>
          {kind === "Car" ? "Registration / fleet ID" : "Driver ID"}
          <input required maxLength={40} readOnly={!!item} name="unit" defaultValue={item?.unit} />
        </label>
      </div>
      {kind === "Car" && (
        <>
          <div className="ra-pair">
            <label className="ra-check">
              <input type="checkbox" name="self" defaultChecked={item?.self_drive ?? true} />
              Self-drive
            </label>
            <label className="ra-check">
              <input type="checkbox" name="driver" defaultChecked={item?.chauffeur ?? true} />
              With driver
            </label>
          </div>
          <div className="ra-pair">
            <label>Vehicle category
              <select name="category" defaultValue={item?.category ?? "Other"}>
                {["Hatchback", "Sedan", "SUV", "MPV", "Luxury", "Other"].map((value) => <option key={value}>{value}</option>)}
              </select>
            </label>
            <label>Seats
              <input type="number" name="seats" min={1} max={20} step={1} required defaultValue={item?.seats ?? 5} />
            </label>
            <label>Transmission
              <select name="transmission" defaultValue={item?.transmission ?? "Not specified"}>
                <option>Not specified</option><option>Manual</option><option>Automatic</option>
              </select>
            </label>
            <label>Fuel type
              <select name="fuelType" defaultValue={item?.fuel_type ?? "Not specified"}>
                {["Not specified", "Petrol", "Diesel", "CNG", "Electric", "Hybrid"].map((value) => <option key={value}>{value}</option>)}
              </select>
            </label>
          </div>
          <p>Self-drive prices · per started 24 hours</p>
          <div className="ra-pair">
            <Num name="daily" title="Daily rent (₹)" initial={item ? item.daily / 100 : 2499} />
            <Num name="deposit" title="Refundable deposit (₹)" initial={item ? item.deposit / 100 : 5000} />
            <Num name="km" title="Included km/day" initial={item?.km ?? 250} />
            <Num name="perKm" title="Extra ₹/km" initial={item ? item.per_km / 100 : 8} />
          </div>
          <MediaPicker
            siteId={siteId}
            label="Vehicle photograph"
            assetId={photoAssetId}
            previewUrl={photoAssetId ? "/api/sites/" + encodeURIComponent(siteId) + "/assets/" + encodeURIComponent(photoAssetId) + "/image" : undefined}
            altText={photoAlt}
            onChange={(nextAssetId, nextAltText) => { setPhotoAssetId(nextAssetId); setPhotoAlt(nextAltText); }}
          />
        </>
      )}
      <button className="ra-action">
        {item ? "Update" : "Add"} {kind.toLowerCase()}
      </button>
    </form>
  );
}
const tabs = ["Bookings", "Fleet", "Calendar", "Customers", "Payments", "Settings"];
export default function Fleet({ site, name }: { site: string; name: string }) {
  const [desk, setDesk] = useState<Desk | null>(null),
    [tab, setTab] = useState(tabs[0]),
    [filter, setFilter] = useState(""), [stageFilter, setStageFilter] = useState("");
  const { run, busy, message, setMessage } = useTask();
  useEffect(() => {
    let active = true;
    command<Desk>(site, "desk")
      .then((x) => {
        if (active) setDesk(x);
      })
      .catch((e) => {
        if (active) setMessage(e.message);
      });
    return () => {
      active = false;
    };
  }, [site, setMessage]);
  useEffect(() => {
    let active = true;
    const refreshDesk = async () => {
      if (!active || busy || document.hidden) return;
      try {
        const latest = await command<Desk>(site, "desk");
        if (active) setDesk(latest);
      } catch (cause) {
        if (active) setMessage(cause instanceof Error ? cause.message : "Fleet updates could not be checked. Use Refresh to retry.");
      }
    };
    const timer = window.setInterval(() => { void refreshDesk(); }, 30000);
    window.addEventListener("focus", refreshDesk);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener("focus", refreshDesk); };
  }, [site, busy, setMessage]);
  const act: Act = (op, d) =>
    run(async () => {
      if (op !== "desk") await command(site, op, d);
      if (op === "save" && d.kind === "Car") {
        const updatedDesk = await command<Desk>(site, "desk");
        const resourceId = typeof d.id === "string" ? d.id : updatedDesk.resources.find((resource) =>
          resource.kind === "Car" && resource.unit === String(d.unit).trim().toUpperCase()
        )?.id;
        if (!resourceId) throw new Error("Vehicle saved, but its photo could not be linked. Refresh Fleet Studio and edit the vehicle again.");
        await setRentalResourcePhoto(site, resourceId, typeof d.photoAssetId === "string" && d.photoAssetId ? d.photoAssetId : null, typeof d.photoAlt === "string" ? d.photoAlt : "");
        await setRentalResourceSpecs(site, resourceId, {
          category: typeof d.category === "string" ? d.category : "Other",
          seats: Number(d.seats ?? 5),
          transmission: typeof d.transmission === "string" ? d.transmission : "Not specified",
          fuelType: typeof d.fuelType === "string" ? d.fuelType : "Not specified",
        });
      }
      setDesk(await command<Desk>(site, "desk"));
      setMessage(op === "desk" ? "Up to date" : "Saved");
    });
  const resources = desk?.resources ?? [];
  const trips = desk?.trips ?? [];
  const matching = trips.filter((b) =>
    [b.name, b.phone, b.model, b.id, b.stage, b.service]
      .join(" ")
      .toLowerCase()
      .includes(filter.toLowerCase().trim()) && (tab !== "Bookings" || !stageFilter || b.stage === stageFilter),
  );
  const customerPhones = Array.from(new Set(matching.map((b) => b.phone)));
  const ledger = trips.flatMap((t) => (t.ledger ?? []).map((x) => ({ ...x, trip: t })));
  const resourceLabel = (id: string) => {
    const r = resources.find((x) => x.id === id);
    return r ? r.label + " · " + r.unit : "";
  };
  return (
    <main className="ra fleet-studio-shell">
      <div className="ra-shell">
        <div role="status" className="ro-note">
          {busy ? "Updating…" : message}
        </div>
        <fieldset className="ro-body" disabled={busy}>
          <div className="ra-nav">
            <Link href="/dashboard">← Workspace</Link>
            <Link href={"/dashboard/sites/" + site + "/edit?returnTo=" + encodeURIComponent("/dashboard/sites/" + site + "/fleet")}>Edit website</Link>
            <button onClick={() => act("desk", {})}>Refresh</button>
          </div>
          <div className="ra-row">
            <div>
              <div className="ra-small">{name}</div>
              <h2>Fleet Studio</h2>
            </div>
            <b className="ra-tag">{!desk ? (message ? "Status unavailable" : "Checking status") : desk.live && desk.accepting ? "Taking requests" : "Intake paused"}</b>
          </div>
          {!desk && !message && <p>Loading fleet…</p>}
          {desk && (
            <>
              <div className="ro-metrics">
                <div>
                  Active cars<strong>{resources.filter((x) => x.active && x.kind === "Car").length}</strong>
                </div>
                <div>
                  New requests<strong>{trips.filter((x) => x.stage === "Requested").length}</strong>
                </div>
                <div>
                  On the road<strong>{trips.filter((x) => x.stage === "Driving").length}</strong>
                </div>
                <div>
                  Refunds due
                  <strong>
                    {money(trips.reduce((n, x) => n + (x.stage === "Returned" ? x.refund : 0), 0))}
                  </strong>
                </div>
              </div>
              <nav aria-label="Fleet Studio">
                {tabs.map((t) => (
                  <button
                    key={t}
                    aria-pressed={t === tab}
                    onClick={() => {
                      setFilter("");
                      setStageFilter("");
                      setTab(t);
                    }}
                  >
                    {t}
                  </button>
                ))}
              </nav>
              <h2 className="ra-heading">{tab}</h2>
              {(tab === "Bookings" || tab === "Customers") && (
                <label>
                  Search
                  <input
                    type="search"
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                    placeholder="Name, phone, trip ID, model or status"
                  />
                </label>
              )}
              {tab === "Bookings" && (
                <>
                  <label>Booking status
                    <select value={stageFilter} onChange={(event) => setStageFilter(event.target.value)}>
                      <option value="">All statuses</option>
                      {["Requested", "Offered", "Accepted", "Review", "Confirmed", "Driving", "Returned", "Closed", "Cancelled", "Expired"].map((stage) => <option key={stage} value={stage}>{stage}</option>)}
                    </select>
                  </label>
                  {!matching.length && (
                    <p className="ra-panel">
                      No matching requests. Add cars under Fleet, then check Settings.
                    </p>
                  )}
                  {matching.map((b) => (
                    <TripCard
                      key={b.id + b.stage}
                      trip={b}
                      resources={resources}
                      act={(op, d) => act(op, { ...d, id: b.id })}
                    />
                  ))}
                </>
              )}
              {tab === "Fleet" && (
                <>
                  <div className="ra-pair">
                    {["Car", "Driver"].map((kind) => (
                      <details className="ra-panel" key={kind + resources.length}>
                        <summary>+ Add {kind.toLowerCase()}</summary>
                        <ResourceForm siteId={site} kind={kind} act={act} />
                      </details>
                    ))}
                  </div>
                  {resources.map((r) => (
                    <section className="ra-panel" key={r.id}>
                      {r.kind === "Car" && r.photo_asset_id ? <Image className="ra-fleet-thumbnail" src={"/api/sites/" + encodeURIComponent(site) + "/assets/" + encodeURIComponent(r.photo_asset_id) + "/image"} alt={r.photo_alt || r.label + " vehicle"} width={640} height={400} unoptimized /> : null}
                      <div className="ra-row">
                        <h3>{resourceLabel(r.id)}</h3>
                        <span>
                          {r.kind} · {r.active ? "Active" : "Paused"}
                        </span>
                      </div>
                      {r.kind === "Car" && <p>{r.category ?? "Other"} · {r.seats ?? 5} seats · {r.transmission ?? "Not specified"} · {r.fuel_type ?? "Not specified"}</p>}
                      {r.self_drive && (
                        <p>
                          {money(r.daily)}/day · {money(r.deposit)} deposit
                        </p>
                      )}
                      <div className="ra-row">
                        <button onClick={() => act("toggle", { id: r.id, enabled: !r.active })}>
                          {r.active ? "Pause" : "Resume"}
                        </button>
                      </div>
                      <details>
                        <summary>Edit details</summary>
                        <ResourceForm siteId={site} item={r} kind={r.kind} act={act} />
                      </details>
                    </section>
                  ))}
                </>
              )}
              {tab === "Calendar" && (
                <>
                  <form className="ra-panel" onSubmit={(e) => act("block", fields(e))}>
                    <h3>Reserve offline or block time</h3>
                    <label>
                      Car or driver
                      <select name="resource" required>
                        {resources.map((r) => (
                          <option key={r.id} value={r.id}>
                            {resourceLabel(r.id)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <Dates />
                    <label>
                      Reason
                      <input
                        required
                        name="reason"
                        maxLength={100}
                        minLength={2}
                        placeholder="Phone booking, maintenance or time off"
                      />
                    </label>
                    <button className="ra-action" disabled={resources.length === 0}>Block time</button>
                    {!resources.length && <p>Add a car or driver under Fleet before blocking time.</p>}
                  </form>
                  <p>
                    Website bookings include one hour for turnaround. Include buffer time in manual blocks.
                  </p>
                  {desk.calendar.map((c) => (
                    <div className="ra-panel" key={c.id}>
                      <b>
                        {resourceLabel(c.resource)} · {c.reason || "Trip #" + c.trip?.slice(0, 8)}
                      </b>
                      {stamp(c.start)} – {stamp(c.end)} IST
                      {!c.trip && (
                        <button onClick={() => act("unblock", { id: c.id })}>Release block</button>
                      )}
                    </div>
                  ))}
                </>
              )}
              {tab === "Customers" && (
                <div className="ra-panel ro-list">
                  {customerPhones.map((phone) => (
                    <div key={phone} className="ra-row">
                      <b>{matching.find((t) => t.phone === phone)?.name}</b>
                      <a href={"tel:+91" + phone}>{phone}</a>
                      <button
                        onClick={() => {
                          setTab("Bookings");
                          setFilter(phone);
                        }}
                      >
                        View trips
                      </button>
                    </div>
                  ))}
                  {!customerPhones.length && "No matching customers"}
                </div>
              )}
              {tab === "Payments" && (
                <>
                  <div className="ra-panel">
                    <h3>Verified cash flow · {money(ledger.reduce((a, x) => a + x.amount, 0))}</h3>
                    <p>
                      Includes deposits, less completed refunds. Only open trips and recent records are
                      shown. Each transaction must be verified in your own account.
                    </p>
                  </div>
                  {trips
                    .filter((t) => t.claimed || t.stage === "Returned")
                    .map((t) => (
                      <button
                        key={t.id}
                        onClick={() => {
                          setFilter(t.id);
                          setTab("Bookings");
                        }}
                      >
                        Review #{t.id.slice(0, 8)} · {t.stage}
                      </button>
                    ))}
                  <div className="ra-panel ro-list">
                    {ledger.map((l) => (
                      <div key={l.reference} className="ra-row">
                        <span>
                          {stamp(l.recorded)} · {l.reference} · {l.trip.name}
                        </span>
                        <b>{money(l.amount)}</b>
                      </div>
                    ))}
                  </div>
                </>
              )}
              {tab === "Settings" && (
                <section className="ra-panel">
                  <h3>Booking access</h3>
                  <p>
                    {desk.live
                      ? "Published · eligible until " + stamp(desk.until)
                      : "Publish this website and enable at least one service before accepting requests."}
                  </p>
                  <form
                    onSubmit={(event) => {
                      const values = fields(event);
                      void run(async () => {
                        const { error } = await createClient().rpc("rental_configure_access", {
                          p_site_id: site,
                          p_self_drive: values.selfDrive === "yes",
                          p_chauffeur: values.chauffeur === "yes",
                          p_payee: String(values.payee ?? ""),
                        });
                        if (error) throw new Error("Rental settings could not be saved. Check the UPI ID and try again.");
                        setDesk(await command<Desk>(site, "desk"));
                        setMessage("Service settings saved");
                      });
                    }}
                  >
                    <h4>Services offered</h4>
                    <label className="ra-check">
                      <input type="checkbox" name="selfDrive" value="yes" defaultChecked={desk.self} />
                      Self-drive rentals
                    </label>
                    <label className="ra-check">
                      <input type="checkbox" name="chauffeur" value="yes" defaultChecked={desk.driver} />
                      Rentals with driver
                    </label>
                    <label>
                      UPI ID (optional)
                      <input
                        name="payee"
                        type="text"
                        autoComplete="off"
                        maxLength={165}
                        pattern="[A-Za-z0-9._-]{2,100}@[A-Za-z0-9.-]{2,64}"
                        defaultValue={desk.merchant ?? ""}
                        placeholder="name@bank"
                      />
                    </label>
                    <p>UPI QR is shown after an offer is accepted only when the platform UPI setting is enabled and an operator-provided UPI ID is saved. BringMyWeb does not verify UPI ID ownership. The operator must independently confirm the ID belongs to their receiving account, and customers must check the recipient and amount before paying.</p>
                    <button className="ra-action">Save service settings</button>
                  </form>
                  <p>
                    Self-drive · {desk.self ? "Enabled" : "Off"} / Chauffeur ·{" "}
                    {desk.driver ? "Enabled" : "Off"}
                  </p>
                  <p>Merchant · {desk.merchant ?? "Unconfigured"} · Payments and refunds are manually verified.</p>
                  <button
                    className="ra-action"
                    disabled={!desk.accepting && (!desk.live || (!desk.self && !desk.driver))}
                    onClick={() => act("intake", { enabled: !desk.accepting })}
                  >
                    {desk.accepting ? "Pause requests" : "Allow requests when eligible"}
                  </button>
                  {desk.live && <Link href={"/s/" + site}>View rental website →</Link>}
                </section>
              )}
            </>
          )}
        </fieldset>
        <footer>Fleet Studio · Times in IST · Completed trips shown for 90 days from request</footer>
      </div>
    </main>
  );
}
