import { describe, expect, it } from "vitest";
import {
  availability,
  alternative,
  estimate,
  fresh,
  reduce,
  sample,
  schedule,
  settlement,
  valid,
  type Action,
  type Desk,
  type Search,
} from "@/features/rentals/simulation";
import { getTemplatePackage, validateDocumentForTemplate } from "@/features/templates/template-registry";
import { toCustomerTemplateSummary } from "@/features/templates/customer-catalogue";
import { applyReadyMadeSectionVariant } from "@/features/templates/section-library";

const request = { type: "request", model: "creta", search: sample } as const;
const id = 101;
function play(...actions: Action[]): Desk {
  return actions.reduce(reduce, fresh());
}
const offer = { type: "offer", id } as const;
const pay = { type: "pay", id } as const;
const verify = { type: "verify", id } as const;
const tick = { type: "tick" } as const;
describe("private Auto Edition preview", () => {
  it("resolves both identifiers, respects gallery visibility and keeps prices out of the editable document", () => {
    const r = getTemplatePackage("rent-anything-auto")!;
    expect(getTemplatePackage("tpl_rentanything_auto_v1")).toBe(r);
    if (process.env.NEXT_PUBLIC_RENTAL_PILOT === "false") expect(toCustomerTemplateSummary(r)).toBeNull();
    else expect(toCustomerTemplateSummary(r)?.id).toBe(r.manifest.id);
    const changed = applyReadyMadeSectionVariant(r.defaultDocument, r.manifest.id, "fleet", "list");
    expect(validateDocumentForTemplate(r.manifest.id, changed).valid).toBe(true);
    const bad = structuredClone(changed);
    bad.sections[2].props.daily = 1;
    expect(validateDocumentForTemplate(r.manifest.id, bad).valid).toBe(false);
    expect(r.defaultDocument.sections[2].props.layoutVariant).toBe("cards");
  });
  it("bills started days, including the 24-hour boundary, in paise", () => {
    expect(estimate("creta", sample)).toEqual({
      days: 3,
      rent: 749700,
      deposit: 500000,
      total: 1249700,
      km: 750,
    });
    expect(estimate("swift", { ...sample, to: "2026-12-25T09:00" }).days).toBe(1);
    expect(estimate("swift", { ...sample, to: "2026-12-25T09:01" }).days).toBe(2);
    expect(estimate("creta", { ...sample, to: "2026-12-27T10:00" }).days).toBe(4);
  });
  it.each(["", sample.from, "2026-12-23T09:00", "2027-02-02T09:00"])("rejects invalid return %s", (to) => {
    expect(valid({ ...sample, to }, fresh().clock)).toBe(false);
    expect(() => estimate("swift", { ...sample, to })).toThrow();
  });
  it("rejects duplicate requests and an offer after a phone reservation, then releases the block", () => {
    const blocked = play(request, request, { ...request, type: "phone" }, offer);
    expect(blocked.bookings).toHaveLength(1);
    expect(blocked.bookings[0].stage).toBe("Requested");
    expect(blocked.phone[0].resource).toBe("Creta B");
    expect(
      availability(blocked, "creta", { ...sample, from: "2026-12-27T09:59", to: "2026-12-28T09:00" }).unit,
    ).toBeUndefined();
    expect(alternative(blocked, "creta", sample)?.from).toBe("2026-12-27T10:00");
    expect(reduce(reduce(blocked, { type: "clearPhone" }), offer).bookings[0].stage).toBe("Offered");
  });
  it("requires an available driver, then holds both resources for one offer", () => {
    const local: Search = { ...sample, service: "Airport", destination: "Terminal" };
    expect(availability(fresh(), "swift", local).reason).toMatch(/Driver/);
    const later = alternative(fresh(), "swift", local)!;
    const d = play({ ...request, model: "swift", search: later }, { ...offer, fare: 240000 });
    expect(schedule(d).filter((b) => b.reason.startsWith("R101"))).toHaveLength(2);
    expect(availability(d, "creta", later).reason).toMatch(/Driver/);
    expect(availability(d, "creta", { ...later, service: "Self-drive" }).unit).toBe("Creta B");
  });
  it("does not confirm an unverified, cancelled or expired booking", () => {
    expect(play(request, offer, verify).bookings[0].stage).toBe("Offered");
    expect(play(request, offer, tick, pay, verify).bookings[0].stage).toBe("Expired");
    const d = play(request, offer, pay, pay, tick, tick, verify);
    expect(d.bookings[0].stage).toBe("Expired");
    expect(availability(d, "creta", sample).unit).toBe("Creta B");
    expect(play(request, offer, { type: "cancel", id }, pay).bookings[0].stage).toBe("Cancelled");
  });
  it("preserves a single settlement across duplicate actions", () => {
    const d = play(
      request,
      offer,
      pay,
      verify,
      verify,
      { type: "start", id },
      { type: "return", id, km: 850, fuel: 40000 },
      { type: "close", id },
      { type: "close", id },
    );
    expect(d.bookings[0]).toMatchObject({
      stage: "Closed",
      returnInfo: { distanceCharge: 80000, refund: 380000, due: 0 },
    });
    expect(reduce(d, { type: "reset" })).toEqual(fresh());
  });
  it("separates excess charges from the deposit and validates readings", () => {
    expect(settlement(500000, 750, 1500, 0)).toEqual({ refund: 0, due: 100000, distanceCharge: 600000 });
    expect(() => settlement(500000, 750, -30, 0)).toThrow();
    expect(() => settlement(500000, 750, 1, NaN)).toThrow();
  });
});
