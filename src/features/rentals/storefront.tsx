"use client";
import Image from "next/image";
import { useState, useEffect, useRef, useCallback } from "react";
import { Panorama, Vehicle } from "../templates/packages/rent-anything-auto/v1/Vehicle";
import type { SiteDocument } from "../templates/template-types";
import { Dates, Check, fields, useTask, command, money, TripCard, getRentalResourcePhotos, type Car, type Trip } from "./operations";

function capability() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
}
type Saved = { key: string; trip: Trip | null; refreshFailed?: boolean };
type ServiceOptions = { live: boolean; accepting: boolean; selfDrive: boolean; chauffeur: boolean };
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
  return Array.from(new Set(parsed.filter((key): key is string => typeof key === "string" && /^[0-9a-f]{64}$/i.test(key)).map((key) => key.toLowerCase())));
}
async function load(site: string, storage: string) {
  const savedKeys = keys(storage);
  const saved: Saved[] = [];
  // Status checks are independent. Run them together in small batches so a
  // device with several saved trips does not wait for one network round-trip
  // per trip or flood the RPC endpoint with an unbounded burst.
  for (let offset = 0; offset < savedKeys.length; offset += 4) {
    const batch = savedKeys.slice(offset, offset + 4);
    const results = await Promise.all(batch.map(async (key): Promise<Saved> => {
      try {
        return { key, trip: await command<Trip>(site, "status", {}, key) };
      } catch (e) {
        if (e instanceof Error && e.message === "Trip unavailable.") return { key, trip: null };
        return { key, trip: null, refreshFailed: true };
      }
    }));
    saved.push(...results);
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
  const [service, setService] = useState("");
  const [serviceOptions, setServiceOptions] = useState<ServiceOptions | null>(null);
  const [serviceOptionsLoading, setServiceOptionsLoading] = useState(true);
  const [chosen, choose] = useState("");
  const { run, busy, message, setMessage } = useTask();
  const canSearch = Boolean(
    serviceOptions?.live && serviceOptions.accepting &&
    (service === "Self-drive" ? serviceOptions.selfDrive : serviceOptions.chauffeur),
  );
  const pending = useRef("");
  useEffect(() => {
    let active = true;
    void command<unknown>(site, "options", {}, capability()).then((result) => {
      if (!active || !result || typeof result !== "object") return;
      const value = result as Record<string, unknown>;
      if (typeof value.live !== "boolean" || typeof value.accepting !== "boolean" ||
          typeof value.selfDrive !== "boolean" || typeof value.chauffeur !== "boolean") {
        throw new Error("Rental service availability returned an invalid response.");
      }
      const options: ServiceOptions = {
        live: value.live,
        accepting: value.accepting,
        selfDrive: value.selfDrive,
        chauffeur: value.chauffeur,
      };
      setServiceOptions(options);
      if (options.selfDrive) setService("Self-drive");
      else if (options.chauffeur) setService("Local");
      else setService("");
    }).catch((cause: unknown) => {
      if (active) setMessage(cause instanceof Error ? cause.message : "Rental service availability could not be checked.");
    }).finally(() => {
      if (active) setServiceOptionsLoading(false);
    });
    return () => { active = false; };
  }, [site, setMessage]);
  const refreshPromiseRef = useRef<Promise<Saved[]> | null>(null);
  const loadCurrent = useCallback(() => {
    const existing = refreshPromiseRef.current;
    if (existing) return existing;
    const pendingLoad = load(site, storage);
    refreshPromiseRef.current = pendingLoad;
    void pendingLoad.then(
      () => { if (refreshPromiseRef.current === pendingLoad) refreshPromiseRef.current = null; },
      () => { if (refreshPromiseRef.current === pendingLoad) refreshPromiseRef.current = null; },
    );
    return pendingLoad;
  }, [site, storage]);
  const refresh = () => run(async () => { setSaved(await loadCurrent()); });
  useEffect(() => {
    let active = true;
    if (!mine) return;
    const update = async () => {
      try {
        const data = await loadCurrent();
        if (active) setSaved(data);
      } catch (cause) {
        if (active) setMessage(cause instanceof Error ? cause.message : "Refresh to check your latest booking status.");
      }
    };
    if (busy) return;
    const timer = setInterval(() => {
      if (!window.document.hidden) void update();
    }, 30000);
    window.addEventListener("focus", update);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("focus", update);
    };
  }, [mine, busy, site, storage, setMessage, loadCurrent]);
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
              <form
                className="ra-panel"
                onSubmit={(event) => {
                  event.preventDefault();
                  const form = event.currentTarget;
                  const token = String(new FormData(form).get("tripAccessCode") ?? "").trim().toLowerCase();
                  if (!/^[0-9a-f]{64}$/.test(token)) {
                    setMessage("Enter the complete 64-character trip recovery code.");
                    return;
                  }
                  void run(async () => {
                    const existing = keys(storage);
                    localStorage.setItem(storage, JSON.stringify([token, ...existing.filter((key) => key !== token)]));
                    const records = await load(site, storage);
                    const recovered = records.find((record) => record.key === token);
                    if (!recovered || (!recovered.trip && !recovered.refreshFailed)) {
                      localStorage.setItem(storage, JSON.stringify(existing));
                      setSaved(records.filter((record) => record.key !== token));
                      throw new Error("No available trip matched that recovery code. Check it and try again.");
                    }
                    setSaved(records);
                    form.reset();
                    setMessage(recovered.trip ? "Trip recovered on this device." : "Code saved. Refresh when the connection is available.");
                  });
                }}
              >
                <label>
                  Recover a trip on this device
                  <input name="tripAccessCode" type="text" inputMode="text" autoComplete="off" spellCheck={false}
                    minLength={64} maxLength={64} pattern="[A-Fa-f0-9]{64}" required />
                </label>
                <button className="ra-action" type="submit">Recover trip</button>
                <p>Use the private recovery code saved when you made the booking. Anyone with the code can access that trip, so keep it secret.</p>
              </form>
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
                    <summary>Save trip recovery code</summary>
                    <label>
                      Private recovery code
                      <input readOnly value={key} onFocus={(event) => event.currentTarget.select()} aria-label="Trip recovery code" />
                    </label>
                    <button type="button" onClick={() => {
                      if (!navigator.clipboard?.writeText) {
                        setMessage("Copy is unavailable here. Select the recovery code to copy it manually.");
                        return;
                      }
                      void navigator.clipboard.writeText(key).then(
                        () => setMessage("Recovery code copied. Keep it private."),
                        () => setMessage("Copy failed. Select the recovery code to copy it manually."),
                      );
                    }}>Copy recovery code</button>
                    <p>Anyone with this code can view and manage this trip. Store it privately.</p>
                  </details>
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
                        if (!canSearch) {
                          e.preventDefault();
                          setMessage("Booking search is unavailable while services are paused or not configured.");
                          return;
                        }
                        const d = fields(e);
                        void run(async () => {
                          setCars(null);
                          setSearch(d);
                          choose("");
                          const results = await command<Car[]>(site, "search", d, capability());
                          try {
                            const photos = await getRentalResourcePhotos(site);
                            const byResource = new Map(photos.map((photo) => [photo.resource_id, photo]));
                            setCars(results.map((car) => {
                              const photo = byResource.get(car.id);
                              return photo ? { ...car, photo_asset_id: photo.asset_id, photo_alt: photo.alt_text, category: photo.category, seats: photo.seats, transmission: photo.transmission, fuel_type: photo.fuel_type } : car;
                            }));
                          } catch {
                            setCars(results);
                          }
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
                        <select
                          name="service"
                          value={service}
                          disabled={serviceOptionsLoading || !serviceOptions || (!serviceOptions.selfDrive && !serviceOptions.chauffeur)}
                          onChange={(e) => setService(e.target.value)}
                        >
                          {!serviceOptions && <option value="">Service availability unavailable</option>}
                          {serviceOptions && !serviceOptions.selfDrive && !serviceOptions.chauffeur && <option value="">No services enabled</option>}
                          {serviceOptions?.selfDrive && <option value="Self-drive">Self-drive</option>}
                          {serviceOptions?.chauffeur && ["Local", "Airport", "Outstation", "Wedding"].map((s) => (
                            <option key={s} value={s}>With driver · {s}</option>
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
                      <button className="ra-action" disabled={!canSearch || serviceOptionsLoading}>Check availability</button>
                    </form>
                    {serviceOptions && (!serviceOptions.live || !serviceOptions.accepting) && (
                      <p className="ra-panel" role="status">Booking requests are currently paused. Contact the rental operator for availability.</p>
                    )}
                    {serviceOptions && serviceOptions.live && serviceOptions.accepting && !serviceOptions.selfDrive && !serviceOptions.chauffeur && (
                      <p className="ra-panel" role="status">No rental services are enabled yet. Please contact the operator.</p>
                    )}
                    {cars && cars.length === 0 && (
                      <p className="ra-panel">No cars available. Try a different time or service.</p>
                    )}
                    <div className={"ra-cars ra-" + p.layoutVariant}>
                      {cars?.map((car) => (
                        <section key={car.id} className="ra-card">
                          <div className="ra-picture">
                            <span className="ra-tag">{search.service}</span>
                            {car.photo_asset_id
                              ? <Image className="ra-real-photo" src={"/api/public/sites/" + encodeURIComponent(site) + "/assets/" + encodeURIComponent(car.photo_asset_id)} alt={car.photo_alt || car.label + " rental vehicle"} width={960} height={640} unoptimized />
                              : <div className="ra-photo-placeholder" role="img" aria-label={car.label + " photo not provided"}><span>Vehicle photo not provided</span></div>}
                          </div>
                          <div className="ra-info">
                            <h3>{car.label}</h3>
                            <p>{car.category ? car.category + " · " : ""}{car.seats ?? 5} seats · {car.transmission ?? "Transmission not listed"} · {car.fuel_type ?? "Fuel not listed"}</p>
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
                                <button
                                  type="button"
                                  className="ra-link"
                                  onClick={() => {
                                    choose("");
                                    pending.current = "";
                                  }}
                                >
                                  Cancel vehicle selection
                                </button>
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
