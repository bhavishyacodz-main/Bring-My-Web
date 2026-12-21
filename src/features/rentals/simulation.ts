// Deterministic, in-memory editor fixture. Never use these rates or actions for live bookings.
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
export const BUFFER = HOUR;
export const HOLD = 30 * MINUTE;
export const instant = (value: string) =>
  /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value) ? Date.parse(value + ":00+05:30") : NaN;
export const startClock = instant("2026-12-21T10:00");
export const stamp = (at: number) =>
  new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(at);
export const money = (paise: number) =>
  "₹" + (paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
export const models = {
  creta: {
    name: "Hyundai Creta",
    category: "SUV",
    spec: "Automatic · Petrol",
    daily: 249900,
    deposit: 500000,
    units: ["Creta A", "Creta B"],
  },
  swift: {
    name: "Maruti Swift",
    category: "Hatchback",
    spec: "Manual · Petrol",
    daily: 149900,
    deposit: 300000,
    units: ["Swift"],
  },
};
export type Model = keyof typeof models;
export const modelIds = Object.keys(models) as Model[];
export const services = ["Self-drive", "Local", "Airport", "Outstation", "Wedding"] as const;
export type Service = (typeof services)[number];
export type Search = { from: string; to: string; service: Service; destination: string };
export const sample: Search = {
  from: "2026-12-24T09:00",
  to: "2026-12-27T09:00",
  service: "Self-drive",
  destination: "",
};
export type Interval = { start: number; end: number };
export type Block = Interval & { resource: string; reason: string };
export const driver = "Driver 01";
export const baseBlocks: Block[] = [
  {
    resource: "Creta A",
    reason: "Service",
    start: instant("2026-12-21T10:00"),
    end: instant("2026-12-30T11:00"),
  },
  {
    resource: driver,
    reason: "Off duty",
    start: instant("2026-12-25T08:00"),
    end: instant("2026-12-25T20:00"),
  },
];
export const overlaps = (a: Interval, b: Interval) => a.start < b.end && b.start < a.end;
export const interval = (s: Search) => ({ start: instant(s.from), end: instant(s.to) });
export function valid(s: Search, now: number) {
  const { start, end } = interval(s);
  return (
    Number.isFinite(start) && Number.isFinite(end) && start > now && end > start && end - start <= 31 * DAY
  );
}
export function estimate(model: Model, s: Search) {
  const { start, end } = interval(s);
  if (!Number.isFinite(end - start) || end <= start || end - start > 31 * DAY)
    throw new Error("Invalid rental period");
  const days = Math.ceil((end - start) / DAY);
  const car = models[model];
  const rent = days * car.daily;
  return { days, rent, deposit: car.deposit, total: rent + car.deposit, km: days * 250 };
}
export function settlement(deposit: number, included: number, km: number, fuel: number) {
  if (![deposit, included, km, fuel].every((n) => Number.isSafeInteger(n) && n >= 0 && n <= 100000000))
    throw new Error("Invalid return values");
  const distanceCharge = Math.max(0, km - included) * 800;
  const balance = deposit - distanceCharge - fuel;
  return { distanceCharge, refund: Math.max(0, balance), due: Math.max(0, -balance) };
}
type Stage =
  | "Requested"
  | "Offered"
  | "Review"
  | "Confirmed"
  | "On trip"
  | "Returned"
  | "Closed"
  | "Expired"
  | "Cancelled";
export type Booking = {
  id: number;
  model: Model;
  search: Search;
  stage: Stage;
  unit?: string;
  deadline?: number;
  fare?: number;
  deposit: number;
  accepted?: boolean;
  returnInfo?: ReturnType<typeof settlement> & { km: number; fuel: number };
};
export type Desk = { clock: number; bookings: Booking[]; phone: Block[]; message: string };
export function fresh(): Desk {
  return { clock: startClock, bookings: [], phone: [], message: "" };
}
export function schedule(d: Desk): Block[] {
  const result = [...baseBlocks, ...d.phone];
  for (const b of d.bookings) {
    if (!b.unit || !["Offered", "Review", "Confirmed", "On trip"].includes(b.stage)) continue;
    const period = interval(b.search);
    const block = {
      ...period,
      end: period.end + BUFFER,
      resource: b.unit,
      reason: "R" + b.id + " · " + b.stage,
    };
    result.push(block);
    if (b.search.service !== "Self-drive") result.push({ ...block, resource: driver });
  }
  return result;
}
export function availability(d: Desk, model: Model, s: Search) {
  if (!valid(s, d.clock)) return { reason: "Choose a future trip of up to 31 days." };
  const period = interval(s);
  const occupied = schedule(d).filter((b) => overlaps({ ...period, end: period.end + BUFFER }, b));
  if (s.service !== "Self-drive" && occupied.some((b) => b.resource === driver))
    return { reason: "Driver unavailable for these times." };
  const unit = models[model].units.find((name) => !occupied.some((b) => b.resource === name));
  return unit ? { unit, reason: "" } : { reason: "All units reserved or in service." };
}
function localInput(ms: number) {
  return new Date(ms + 330 * MINUTE).toISOString().slice(0, 16);
}
export function alternative(d: Desk, m: Model, s: Search) {
  const { start, end } = interval(s);
  for (const time of [...new Set(schedule(d).map((b) => b.end))].sort((a, b) => a - b)) {
    if (time <= start) continue;
    const later = { ...s, from: localInput(time), to: localInput(time + end - start) };
    if (availability(d, m, later).unit) return later;
  }
}
export type Action =
  | { type: "request" | "phone"; model: Model; search: Search }
  | { type: "reset" | "tick" | "clearPhone" }
  | {
      type: "offer" | "pay" | "verify" | "cancel" | "start" | "return" | "close";
      id: number;
      fare?: number;
      km?: number;
      fuel?: number;
    };
export function reduce(d: Desk, a: Action): Desk {
  const note = (message: string) => ({ ...d, message });
  if (a.type === "reset") return fresh();
  if (a.type === "clearPhone") return { ...d, phone: [], message: "Phone blocks cleared." };
  if (a.type === "tick") {
    const clock = d.clock + HOLD;
    return {
      ...d,
      clock,
      message: "Demo clock advanced 30 minutes.",
      bookings: d.bookings.map((b) =>
        (b.stage === "Offered" || b.stage === "Review") && b.deadline !== undefined && clock >= b.deadline
          ? { ...b, stage: "Expired" }
          : b,
      ),
    };
  }
  if ("model" in a) {
    const { model, search } = a;
    const { unit, reason } = availability(d, model, search);
    if (!unit) return note(reason);
    if (a.type === "phone") {
      const { start, end } = interval(search);
      const block = { resource: unit, reason: "Phone booking", start, end: end + BUFFER };
      return {
        ...d,
        phone: [
          ...d.phone,
          block,
          ...(search.service === "Self-drive" ? [] : [{ ...block, resource: driver }]),
        ],
        message: unit + " reserved by phone.",
      };
    }
    if (search.service !== "Self-drive" && !search.destination.trim()) return note("Enter a destination.");
    if (
      d.bookings.some(
        (b) =>
          b.stage === "Requested" &&
          b.model === model &&
          b.search.from === search.from &&
          b.search.to === search.to &&
          b.search.service === search.service &&
          b.search.destination === search.destination,
      )
    )
      return note("This request is already in Fleet Studio.");
    const q = estimate(model, search);
    const b: Booking = {
      model,
      search: { ...search },
      id: 101 + d.bookings.length,
      stage: "Requested",
      deposit: search.service === "Self-drive" ? q.deposit : 0,
      fare: search.service === "Self-drive" ? q.rent : undefined,
    };
    return {
      ...d,
      bookings: [b, ...d.bookings],
      message: "Request R" + b.id + " sent to Fleet Studio. No payment yet.",
    };
  }
  if (!("id" in a)) return d;
  const b = d.bookings.find((x) => x.id === a.id);
  if (!b) return note("Unknown request.");
  const update = (patch: Partial<Booking>, message: string) => ({
    ...d,
    bookings: d.bookings.map((x) => (x === b ? { ...x, ...patch } : x)),
    message,
  });
  const cutoff = instant(b.search.from);
  if (a.type === "cancel" && ["Requested", "Offered"].includes(b.stage))
    return update({ stage: "Cancelled" }, "Request cancelled.");
  if (a.type === "offer" && b.stage === "Requested") {
    const { unit, reason } = availability(d, b.model, b.search);
    if (!unit) return note(reason + " Offer declined. Try another time.");
    const fare = b.fare ?? a.fare;
    if (!fare || !Number.isSafeInteger(fare) || fare <= 0 || fare > 100000000)
      return note("Enter a valid fare.");
    return update(
      { stage: "Offered", unit, fare, deadline: Math.min(d.clock + HOLD, cutoff) },
      "Offer held. Accept in My trips.",
    );
  }
  if (a.type === "pay" && b.stage === "Offered" && b.deadline && b.deadline > d.clock)
    return update(
      { stage: "Review", accepted: true, deadline: Math.min(cutoff, b.deadline + HOLD) },
      "Sample payment reported. Operator review required.",
    );
  if (a.type === "verify" && b.stage === "Review" && b.deadline && b.deadline > d.clock)
    return update({ stage: "Confirmed" }, "Sample receipt verified. Booking confirmed.");
  if (a.type === "start" && b.stage === "Confirmed" && b.unit) {
    if (
      d.bookings.some(
        (x) =>
          x.stage === "On trip" &&
          (x.unit === b.unit || (x.search.service !== "Self-drive" && b.search.service !== "Self-drive")),
      )
    )
      return note("Resource still out. Finish the earlier trip first.");
    return update({ stage: "On trip" }, "Simulated pickup complete.");
  }
  if (a.type === "return" && b.stage === "On trip") {
    const km = a.km ?? 0,
      fuel = a.fuel ?? 0;
    const info =
      b.search.service === "Self-drive"
        ? settlement(b.deposit, estimate(b.model, b.search).km, km, fuel)
        : settlement(0, 0, 0, 0);
    return update(
      { stage: "Returned", returnInfo: { km, fuel, ...info } },
      "Inspection complete. Check the settlement.",
    );
  }
  if (a.type === "close" && b.stage === "Returned")
    return update({ stage: "Closed" }, "Sample settlement recorded once.");
  return note("Action no longer available.");
}
