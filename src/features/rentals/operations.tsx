"use client";
import { useState, useEffect, useRef, type FormEvent } from "react";
import { QRCodeSVG } from "qrcode.react";
import { createClient } from "@/lib/supabase/client";
import "../templates/packages/rent-anything-auto/v1/styles.css";
import "./operations.css";

export type Fields = Record<string, string | boolean | number>;
export type Car = { id: string; label: string; fare: number; deposit: number; km: number; per_km: number; photo_asset_id?: string | null; photo_alt?: string; category?: string; seats?: number; transmission?: string; fuel_type?: string };
export type Resource = Omit<Car, "fare"> & {
  unit: string;
  kind: "Car" | "Driver";
  active: boolean;
  daily: number;
  self_drive: boolean;
  chauffeur: boolean;
  photo_asset_id?: string | null;
  photo_alt?: string;
  category?: string;
  seats?: number;
  transmission?: string;
  fuel_type?: string;
};
export type Trip = Omit<Car, "label"> & {
  model: string;
  pickup: string;
  dropoff: string;
  stage: string;
  service: string;
  destination: string;
  deadline: string | null;
  terms: string | null;
  paid: number;
  refund: number;
  extra: number;
  hours: number;
  per_hour: number;
  start_km: number | null;
  end_km: number | null;
  disputed: boolean;
  payee?: string;
  reported?: boolean;
};
export type RecordTrip = Trip & {
  name: string;
  phone: string;
  car: string;
  driver: string;
  claimed: string;
  incident: string;
  ledger: { amount: number; reference: string; recorded: string }[] | null;
  history: { action: string; at: string; detail: Fields }[] | null;
};
export const money = (n: number) => "₹" + (n / 100).toLocaleString("en-IN");
export const stamp = (s: string) =>
  new Date(s).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
export function fields(e: FormEvent<HTMLFormElement>) {
  e.preventDefault();
  const d = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
  for (const k of ["pickup", "dropoff"]) if (d[k]) d[k] += ":00+05:30";
  return d;
}
export async function command<T>(
  site: string,
  op: string,
  d: Fields = {},
  token: string | null = null,
): Promise<T> {
  const { data, error } = await createClient().rpc("rental_command", {
    p_site: site,
    p_action: op,
    p_data: d,
    p_token: token,
  });
  if (error)
    throw new Error(
      error.code === "P0001"
        ? error.message
        : error.code === "23P01"
          ? "The car or driver is booked for this time. Choose another."
          : error.code === "23505"
            ? "That unit or payment reference is already in use."
            : "Could not complete this action. Check the details and refresh.",
    );
  return data as T;
}

export async function setRentalResourcePhoto(siteId: string, resourceId: string, assetId: string | null, altText: string) {
  const { error } = await createClient().rpc("set_rental_resource_photo", {
    p_site_id: siteId,
    p_resource_id: resourceId,
    p_asset_id: assetId,
    p_alt_text: altText,
  });
  if (error) throw new Error("The vehicle photo could not be saved. Check that the image belongs to this website and try again.");
}

export async function setRentalResourceSpecs(siteId: string, resourceId: string, details: { category: string; seats: number; transmission: string; fuelType: string }) {
  const { error } = await createClient().rpc("set_rental_resource_specs", {
    p_site_id: siteId, p_resource_id: resourceId, p_category: details.category,
    p_seats: details.seats, p_transmission: details.transmission, p_fuel_type: details.fuelType,
  });
  if (error) throw new Error("Vehicle specifications could not be saved. Check the values and try again.");
}
export async function getRentalResourcePhotos(siteId: string): Promise<Array<{ resource_id: string; asset_id: string | null; alt_text: string; category: string; seats: number; transmission: string; fuel_type: string }>> {
  const { data, error } = await createClient().rpc("get_rental_resource_photos", { p_site_id: siteId });
  if (error) throw new Error("Vehicle details could not be loaded.");
  return Array.isArray(data) ? data.filter((item): item is { resource_id: string; asset_id: string | null; alt_text: string; category: string; seats: number; transmission: string; fuel_type: string } =>
    Boolean(item) && typeof item.resource_id === "string" && (typeof item.asset_id === "string" || item.asset_id === null) &&
    typeof item.alt_text === "string" && typeof item.category === "string" && typeof item.seats === "number" &&
    typeof item.transmission === "string" && typeof item.fuel_type === "string"
  ) : [];
}
export function useTask() {
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function run(job: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage("");
    try {
      await job();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  return { run, busy, message, setMessage };
}
export function formatIstDateTimeLocal(value: Date) {
  const shifted = new Date(value.getTime() + 330 * 60 * 1000);
  const pad = (part: number) => String(part).padStart(2, "0");
  return shifted.getUTCFullYear() + "-" + pad(shifted.getUTCMonth() + 1) + "-" +
    pad(shifted.getUTCDate()) + "T" + pad(shifted.getUTCHours()) + ":" + pad(shifted.getUTCMinutes());
}
export function Dates() {
  const [pickup, setPickup] = useState("");
  const [dropoff, setDropoff] = useState("");
  const minimum = formatIstDateTimeLocal(new Date(Date.now() + 5 * 60 * 1000));
  return (
    <div className="ra-pair">
      <label>
        Pickup · IST
        <input
          type="datetime-local"
          name="pickup"
          min={minimum}
          value={pickup}
          onChange={(event) => {
            const next = event.target.value;
            setPickup(next);
            if (dropoff && dropoff <= next) setDropoff("");
          }}
          required
        />
      </label>
      <label>
        Return · IST
        <input
          type="datetime-local"
          name="dropoff"
          min={pickup || minimum}
          value={dropoff}
          onChange={(event) => setDropoff(event.target.value)}
          required
        />
      </label>
    </div>
  );
}
export function Num({
  name,
  title,
  initial,
  min = 0,
}: {
  name: string;
  title: string;
  initial?: number;
  min?: number;
}) {
  return (
    <label>
      {title}
      <input required type="number" name={name} min={min} step="1" defaultValue={initial} />
    </label>
  );
}
export function Check({ children, name = "checked" }: { children: string; name?: string }) {
  return (
    <label className="ra-check">
      <input name={name} type="checkbox" value="yes" required />
      {children}
    </label>
  );
}
function Receipt({ amount, refund = false }: { amount?: number; refund?: boolean }) {
  return (
    <>
      {amount !== undefined && (
        <Num title={refund ? "Refund sent (₹)" : "Credit received (₹)"} name="amount" min={1} />
      )}
      <label>
        Transaction reference
        <input
          name="reference"
          autoComplete="off"
          required
          pattern={"[A-Za-z0-9\\-]{6,40}"}
          minLength={6}
          maxLength={40}
        />
      </label>
      {amount !== undefined && (
        <Check>
          {refund
            ? "I checked the outgoing refund in my account."
            : "I verified this credit in my account."}
        </Check>
      )}
    </>
  );
}
function Pay({ b, merchant }: { b: Trip; merchant: string }) {
  if (!b.payee || process.env.NEXT_PUBLIC_RENTAL_UPI !== "true")
    return (
      <p>
        QR payments are disabled. Contact the operator for payment arrangements. Only report a transfer you
        actually made.
      </p>
    );
  const uri =
    "upi://pay?" +
    new URLSearchParams({
      pa: b.payee,
      pn: merchant,
      am: ((b.fare + b.deposit) / 100).toFixed(2),
      cu: "INR",
      tn: "Trip " + b.id.slice(0, 8),
    })
      .toString()
      .replaceAll("+", "%20");
  return (
    <div className="ro-pay">
      <QRCodeSVG value={uri} size={172} marginSize={4} />
      <p>
        Check the recipient and amount before paying. {b.payee} · {money(b.fare + b.deposit)}
      </p>
      <a href={uri}>Open UPI app</a>
    </div>
  );
}
export function TripCard({
  trip: b,
  resources,
  act,
  merchant = "",
}: {
  trip: Trip | RecordTrip;
  resources?: Resource[];
  act: (op: string, data: Fields) => void;
  merchant?: string;
}) {
  const [elapsed, setElapsed] = useState<string | null>(null);
  useEffect(() => {
    const deadline = b.deadline;
    if (!deadline || !["Offered", "Accepted"].includes(b.stage)) return;
    const timer = setTimeout(() => setElapsed(deadline), Math.max(0, Date.parse(deadline) - Date.now()));
    return () => clearTimeout(timer);
  }, [b.deadline, b.stage]);
  const expired = !!b.deadline && elapsed === b.deadline;
  const record = "name" in b ? b : null;
  const self = b.service === "Self-drive";
  const stage = b.stage;
  const balance = b.refund ? -b.refund : Math.max(b.extra - b.deposit, 0);
  const unit = (id: string) => resources?.find((r) => r.id === id)?.unit;
  const submit = (op: string) => (e: FormEvent<HTMLFormElement>) => act(op, fields(e));
  const verification =
    record && ["Accepted", "Review", "Expired", "Cancelled"].includes(stage) && b.terms && b.paid === 0;
  return (
    <article className="ra-panel ro-trip">
      <div className="ra-row">
        <span className="ra-small">
          #{b.id.slice(0, 8)} · {b.service}
        </span>
        <b className="ra-tag">{stage}</b>
      </div>
      <h3>
        {b.model}{" "}
        {record && (
          <>
            · {unit(record.car)} {record.driver && " / Driver " + unit(record.driver)}
          </>
        )}
      </h3>
      {record && (
        <p>
          {record.name} · <a href={"tel:+91" + record.phone}>{record.phone}</a>
        </p>
      )}
      <p>
        {stamp(b.pickup)} → {stamp(b.dropoff)} IST {b.destination && " · " + b.destination}
      </p>
      {b.deadline && (
        <b>
          {stage === "Review" ? "Review by" : stage === "Requested" ? "Request expires" : "Offer expires"}{" "}
          {stamp(b.deadline)} IST
        </b>
      )}
      {b.fare > 0 ? (
        <>
          <div className="ra-row">
            <span>
              Fare {money(b.fare)} · Deposit {money(b.deposit)}
            </span>
            <strong>Total {money(b.fare + b.deposit)}</strong>
          </div>
          <p>
            {b.km} km included · {money(b.per_km)}/extra km{" "}
            {!self && " · " + b.hours + " h included · " + money(b.per_hour) + "/extra hour"}
          </p>
        </>
      ) : (
        <p>Waiting for a driver quote</p>
      )}
      {b.terms && <p>{b.terms}</p>}
      {b.paid > 0 && <p>Receipt verified · {money(b.paid)}</p>}
      {b.start_km !== null && (
        <p>
          Odometer {b.start_km} {b.end_km !== null && " → " + b.end_km} km
        </p>
      )}
      {["Returned", "Closed"].includes(stage) && (
        <strong>
          Extras {money(b.extra)} · {balance < 0 ? "Refund" : "Additional payment"}{" "}
          {money(Math.abs(balance))} {stage === "Closed" ? "settled" : "due"}
        </strong>
      )}
      {record && stage === "Requested" && (
        <form onSubmit={submit("offer")}>
          {!self && (
            <>
              <label>
                Assign driver
                <select name="driver" required defaultValue="">
                  <option value="">Select driver</option>
                  {resources
                    ?.filter((r) => r.active && r.kind === "Driver")
                    .map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.label} · {r.unit}
                      </option>
                    ))}
                </select>
              </label>
              <Num name="fare" title="Package fare (₹)" min={1} />
              <div className="ra-pair">
                <Num name="hours" title="Included hours" initial={8} min={1} />
                <Num name="km" title="Included km" initial={80} />
                <Num name="perHour" title="Extra ₹/hour" initial={200} />
                <Num name="perKm" title="Extra ₹/km" initial={15} />
              </div>
            </>
          )}
          <label>
            Pickup details and conditions
            <input
              required
              minLength={3}
              maxLength={500}
              name="terms"
              placeholder="Pickup desk, ID, fuel and cancellation terms"
            />
          </label>
          <button className="ra-action">Send 30-minute offer</button>
        </form>
      )}
      {expired && <b>Offer expired. Refresh to check the latest status.</b>}
      {!expired && !record && stage === "Offered" && (
        <button className="ra-action" onClick={() => act("accept", {})}>
          Accept offer and terms
        </button>
      )}
      {!expired && !record && stage === "Accepted" && (
        <>
          <Pay b={b} merchant={merchant} />
          <form onSubmit={submit("report")}>
            <Receipt />
            <button className="ra-action">Report payment for review</button>
          </form>
        </>
      )}
      {!record && b.reported && (
        <p>
          Payment reported. The operator must verify receipt. Contact the operator if the hold has expired.
        </p>
      )}
      {verification && (
        <>
          <p>
            {record.claimed ? "Reported reference " + record.claimed : "No payment reported."}{" "}
            {["Expired", "Cancelled"].includes(stage) && "A late credit must be refunded."}
          </p>
          <details>
            <summary>Verify receipt · {money(b.fare + b.deposit)}</summary>
            <form onSubmit={submit("verify")}>
              <Receipt amount={b.fare + b.deposit} />
              <button className="ra-action">Record verified credit</button>
            </form>
          </details>
          {stage === "Review" && (
            <button onClick={() => act("reject", {})}>Reject incorrect reference</button>
          )}
        </>
      )}
      {record && ["Confirmed", "Driving"].includes(stage) && (
        <form onSubmit={submit(stage === "Driving" ? "return" : "pickup")}>
          <Num name="reading" title="Odometer (km)" min={b.start_km ?? 0} />
          <label>
            Fuel, condition and charge details
            <input required name="condition" minLength={3} maxLength={300} />
          </label>
          {stage === "Driving" ? (
            <Num name="charges" title="Other charges (₹)" initial={0} />
          ) : (
            <Check>Identity, licence, vehicle and handover checks complete</Check>
          )}
          <button className="ra-action">{stage === "Driving" ? "Record return" : "Start trip"}</button>
        </form>
      )}
      {record && stage === "Returned" && !b.disputed && (
        <form onSubmit={submit("settle")}>
          {balance !== 0 && <Receipt amount={Math.abs(balance)} refund={balance < 0} />}
          <button className="ra-action">Confirm settlement</button>
        </form>
      )}
      {["Requested", "Offered", "Accepted", "Review", "Confirmed"].includes(stage) && (
        <details>
          <summary>Cancel trip</summary>
          <p>Release the car and any driver. A verified payment is due back in full.</p>
          <button onClick={() => act("cancel", {})}>Confirm cancellation</button>
        </details>
      )}
      {b.disputed && <p className="ra-warn">Issue under review {record?.incident}</p>}
      {((!b.disputed && ["Confirmed", "Driving", "Returned", "Closed"].includes(stage)) ||
        (record && b.disputed)) && (
        <details>
          <summary>{b.disputed ? "Resolve issue" : "Report issue"}</summary>
          <form onSubmit={submit(b.disputed ? "resolve" : "dispute")}>
            <label>
              Details
              <input required name="reason" minLength={3} maxLength={400} />
            </label>
            <button>Save details</button>
          </form>
        </details>
      )}
      {record && (
        <details>
          <summary>Activity &amp; payments</summary>
          {record.history?.map((x, i) => (
            <p key={i}>
              {stamp(x.at)} · {x.action}{" "}
              {Object.entries(x.detail)
                .map(([k, v]) => k + " " + v)
                .join(" · ")}
            </p>
          ))}
          {record.ledger?.map((x) => (
            <p key={x.reference}>
              {stamp(x.recorded)} · {x.reference} · {money(x.amount)}
            </p>
          ))}
        </details>
      )}
    </article>
  );
}
