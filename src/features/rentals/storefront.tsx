"use client";
import { useState, useEffect, useRef } from "react";
import { Panorama, Vehicle } from "../templates/packages/rent-anything-auto/v1/Vehicle";
import type { SiteDocument } from "../templates/template-types";
import { Dates, Check, fields, useTask, command, money, TripCard, type Car, type Trip } from "./operations";

function capability() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
}
type Saved = { key: string; trip: Trip | null; refreshFailed?: boolean };
function keys(storage: string) {
  let raw: string | null;
  try {
    raw = localStorage.getItem(storage);
  } catch {
    throw new Error("Saved trips are unavailable because this browser is blocking site storage. Check browser storage settings and try again.");
  }
  if (raw === null) return [];
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch {
    throw new Error("The saved trip list could not be read. Keep this browser's site data and contact the rental operator with your booking reference.");
  }
  if (!Array.isArray(parsed)) {
    throw new Error("The saved trip list has an unexpected format. Keep this browser's site data and contact the rental operator.");
  }
  return parsed.filter((key): key is string => typeof key === "string" && /^[0-9a-f]{64}$/.test(key));
}
async function load(site: string, storage: string) {
  const saved: Saved[] = [];
  for (const key of keys(storage)) {
    try {
      saved.push({ key, trip: await command<Trip>(site, "status", {}, key) });
    } catch (e) {
      if (e instanceof Error && e.message === "Trip unavailable.") saved.push({ key, trip: null });
      else saved.push({ key, trip: null, refreshFailed: true });
    }
  }
  return saved;
}
export default function Storefront({ site, document }: { site: string; document: SiteDocument }) {
  const identity = document.sections.find((x) => x.type === "identity")?.props;
  const merchant = String(identity?.businessName);
  const storage = "ra.trips." + site;
  const [mine, setMine] = useState(false),
    [saved, setSaved] = useState<Saved[]>([]);
  const [search, setSearch] = useState<Record<string, string>>({}),
    [cars, setCars] = useState<Car[] | null>(null);
  const [service, setService] = useState("Self-drive");
  const [chosen, choose] = useState("");
  const { run, busy, message, setMessage } = useTask();
  const pending = useRef("");
  const refreshLock = useRef(false);
  const refreshSequence = useRef(0);
  const refresh = () => run(async () => {
    if (refreshLock.current) return;
    refreshLock.current = true;
    const sequence = ++refreshSequence.current;
    try {
      const data = await load(site, storage);
      if (sequence === refreshSequence.current) setSaved(data);
    } finally { refreshLock.current = false; }
  });
  useEffect(() => {
    let active = true;
    if (!mine) return;
    const update = async () => {
      if (refreshLock.current) return;
      refreshLock.current = true;
      const sequence = ++refreshSequence.current;
      try {
        const data = await load(site, storage);
        if (active && sequence === refreshSequence.current) setSaved(data);
      } catch (cause) {
        if (active) setMessage(cause instanceof Error ? cause.message : "Refresh to check your latest booking status.");
      } finally {
        refreshLock.current = false;
      }
    };
    if (busy) return;
    const timer = setInterval(() => {
      if (!window.document.hidden) void update();
    }, 30000);
    window.addEventListener("focus", update);
    return () => {
      active = false;
      refreshSequence.current += 1;
      clearInterval(timer);
      window.removeEventListener("focus", update);
    };
  }, [mine, busy, site, storage, setMessage]);
  function openTrips() {
    setMine(true);
    refresh();
    window.scrollTo(0, 0);
  }
  return (
    <div className="ra" data-palette={String(identity?.palette)}>
      <div className="ra-shell">
        <div role="status" className="ro-note">
          {busy ? "Updating…" : message}
        </div>
        <fieldset className="ro-body" disabled={busy}>
          <div className="ra-nav">
            <div className="ra-logo">
              <b>{merchant}</b>
            </div>
            <nav aria-label="Car rental">
              <button
                aria-pressed={!mine}
                onClick={() => {
                  setMine(false);
                  setCars(null);
                  setMessage("");
                }}
              >
                Find a car
              </button>
              <button aria-pressed={mine} onClick={openTrips}>
                My trips
              </button>
            </nav>
          </div>
          {mine ? (
            <>
              <div className="ra-row">
                <h2>My trips</h2>
                <button onClick={refresh}>Refresh</button>
              </div>
              <p>
                Private to this browser. Keep your reference for the operator. On a shared device, remove
                the trip after use.
              </p>
              {!saved.length && !busy && <div className="ra-panel">No saved trips on this device.</div>}
              {saved.map(({ key, trip, refreshFailed }) => (
                <section key={key}>
                  {trip ? (
                    <TripCard
                      trip={trip}
                      merchant={merchant}
                      act={(op, d) =>
                        run(async () => {
                          await command(site, op, d, key);
                          setSaved(await load(site, storage));
                        })
                      }
                    />
                  ) : (
                    <p role={refreshFailed ? "alert" : "status"}>{refreshFailed ? "This trip's latest status could not be checked. Use Refresh to try again." : "Trip unavailable or expired. Refresh before requesting again."}</p>
                  )}
                  <details>
                    <summary>Remove from device</summary>
                    <p>
                      This permanently removes your access on this device. Your booking stays with the
                      operator.
                    </p>
                    <button
                      onClick={() =>
                        run(async () => {
                          localStorage.setItem(
                            storage,
                            JSON.stringify(keys(storage).filter((k) => k !== key)),
                          );
                          setSaved(await load(site, storage));
                        })
                      }
                    >
                      Forget this trip
                    </button>
                  </details>
                </section>
              ))}
            </>
          ) : (
            document.sections
              .filter((x) => x.enabled)
              .map(({ props: p, type, id }) =>
                type === "hero" ? (
                  <section key={id} className={"ra-hero ra-" + p.layoutVariant}>
                    <Panorama />
                    <Vehicle />
                    <div className="ra-story">
                      <div className="ra-small">{String(identity?.city)} · Car rentals</div>
                      <h2>{String(p.headline)}</h2>
                      <p>{String(p.subtitle)}</p>
                    </div>
                  </section>
                ) : type === "guide" ? (
                  <details className="ra-panel" key={id}>
                    <summary>{String(p.heading)}</summary>
                    <p>{String(p.instructions)}</p>
                  </details>
                ) : type === "fleet" ? (
                  <section key={id}>
                    <form
                      className="ra-search"
                      onChange={() => {
                        setCars(null);
                        choose("");
                      }}
                      onSubmit={(e) => {
                        const d = fields(e);
                        void run(async () => {
                          setCars(null);
                          setSearch(d);
                          choose("");
                          setCars(await command<Car[]>(site, "search", d, capability()));
                        });
                      }}
                    >
                      <div className="ra-row">
                        <h2>{String(p.heading)}</h2>
                        <b>
                          {String(p.pickupPoint)} · {String(identity?.city)}
                        </b>
                      </div>
                      <label>
                        Service
                        <select name="service" value={service} onChange={(e) => setService(e.target.value)}>
                          <option>Self-drive</option>
                          {["Local", "Airport", "Outstation", "Wedding"].map((s) => (
                            <option key={s} value={s}>
                              With driver · {s}
                            </option>
                          ))}
                        </select>
                      </label>
                      <Dates />
                      {service !== "Self-drive" && (
                        <label>
                          Destination
                          <input name="destination" required minLength={2} maxLength={180} />
                        </label>
                      )}
                      <button className="ra-action">Check availability</button>
                    </form>
                    {cars && cars.length === 0 && (
                      <p className="ra-panel">No cars available. Try a different time or service.</p>
                    )}
                    <div className={"ra-cars ra-" + p.layoutVariant}>
                      {cars?.map((car, i) => (
                        <section key={car.id} className="ra-card">
                          <div className="ra-picture">
                            <span className="ra-tag">{search.service}</span>
                            <Vehicle compact={i % 2 === 1} />
                          </div>
                          <div className="ra-info">
                            <h3>{car.label}</h3>
                            {car.fare > 0 ? (
                              <>
                                <p>
                                  {car.km} km included · {money(car.per_km)}/extra km
                                </p>
                                <div className="ra-row">
                                  <span>Rental {money(car.fare)}</span>
                                  <span>Deposit {money(car.deposit)}</span>
                                </div>
                                <strong>Total {money(car.fare + car.deposit)}</strong>
                              </>
                            ) : (
                              <p>Request an itemised quote with driver.</p>
                            )}
                            {chosen !== car.id ? (
                              <button
                                className="ra-action"
                                onClick={() => {
                                  choose(car.id);
                                  pending.current = "";
                                }}
                              >
                                Choose {car.label}
                              </button>
                            ) : (
                              <form
                                onSubmit={(e) => {
                                  const d = fields(e);
                                  void run(async () => {
                                    const key = pending.current || capability();
                                    pending.current = key;
                                    const list = keys(storage);
                                    if (!list.includes(key))
                                      localStorage.setItem(storage, JSON.stringify([key, ...list]));
                                    await command(site, "request", { ...search, ...d, car: car.id }, key);
                                    pending.current = "";
                                    setMine(true);
                                    setCars(null);
                                    window.scrollTo(0, 0);
                                    setSaved(await load(site, storage));
                                  });
                                }}
                              >
                                <label>
                                  Full name
                                  <input
                                    required
                                    name="name"
                                    autoComplete="name"
                                    minLength={2}
                                    maxLength={80}
                                  />
                                </label>
                                <label>
                                  Mobile number
                                  <input
                                    required
                                    name="phone"
                                    type="tel"
                                    inputMode="numeric"
                                    autoComplete="tel-national"
                                    pattern="[6-9][0-9]{9}"
                                    maxLength={10}
                                  />
                                </label>
                                <Check name="consent">
                                  Share these details with this rental operator to arrange my trip.
                                </Check>
                                <p>
                                  A request doesn’t reserve the car. Check My trips for the operator’s
                                  offer.
                                </p>
                                <button className="ra-action">Request booking</button>
                              </form>
                            )}
                          </div>
                        </section>
                      ))}
                    </div>
                  </section>
                ) : null,
              )
          )}
        </fieldset>
        <footer>{merchant} · All times in India Standard Time</footer>
      </div>
    </div>
  );
}
