import { describe, expect, it } from "vitest";
import {
  COMMERCIAL_PLANS,
  COMMERCIAL_TEMPLATE_IDS,
  FREE_ACCOUNT_LIMITS,
  getCommercialPlan,
  listCommercialPlansForTemplate,
} from "@/features/billing/plan-catalog";

describe("BringMyWeb Version 1.0 plan catalogue", () => {
  it("contains the approved duration set for every registered template", () => {
    expect(COMMERCIAL_PLANS).toHaveLength(18);
    for (const templateId of [
      COMMERCIAL_TEMPLATE_IDS.bioStudio,
      COMMERCIAL_TEMPLATE_IDS.skillBridge,
      COMMERCIAL_TEMPLATE_IDS.rentAnything,
    ]) {
      expect(listCommercialPlansForTemplate(templateId)).toHaveLength(5);
    }
    expect(listCommercialPlansForTemplate(COMMERCIAL_TEMPLATE_IDS.gymMembershipManager)
      .map((plan) => plan.durationDays)).toEqual([30, 90, 180]);
  });

  it("matches the approved INR prices", () => {
    expect(listCommercialPlansForTemplate(COMMERCIAL_TEMPLATE_IDS.bioStudio).map((plan) => plan.priceInr))
      .toEqual([79, 199, 499, 899, 1499]);
    expect(listCommercialPlansForTemplate(COMMERCIAL_TEMPLATE_IDS.skillBridge).map((plan) => plan.priceInr))
      .toEqual([129, 349, 899, 1599, 2799]);
    expect(listCommercialPlansForTemplate(COMMERCIAL_TEMPLATE_IDS.rentAnything).map((plan) => plan.priceInr))
      .toEqual([199, 599, 1499, 2699, 4999]);
    expect(listCommercialPlansForTemplate(COMMERCIAL_TEMPLATE_IDS.gymMembershipManager)
      .map((plan) => plan.priceInr)).toEqual([299, 499, 749]);
  });

  it("keeps template resource limits attached to the correct plan", () => {
    const bio = getCommercialPlan(COMMERCIAL_TEMPLATE_IDS.bioStudio, 30);
    const skill = getCommercialPlan(COMMERCIAL_TEMPLATE_IDS.skillBridge, 30);
    const rental = getCommercialPlan(COMMERCIAL_TEMPLATE_IDS.rentAnything, 30);
    const gym = getCommercialPlan(COMMERCIAL_TEMPLATE_IDS.gymMembershipManager, 90);
    expect(bio?.limits).toMatchObject({ storageMb: 100, trafficGbPer30Days: 5, productsOrServices: 50 });
    expect(skill?.limits).toMatchObject({ storageMb: 250, trafficGbPer30Days: 10, courses: 30, faculty: 20, enquiriesPer30Days: 500 });
    expect(rental?.limits).toMatchObject({ storageMb: 500, trafficGbPer30Days: 20, vehicles: 30, drivers: 20, enquiriesPer30Days: 1000, bookingRequestsPer30Days: 300 });
    expect(rental?.support).toBe("priority");
    expect(gym?.limits).toMatchObject({ storageMb: 100, trafficGbPer30Days: 5, productsOrServices: 50, enquiriesPer30Days: "whatsapp-based" });
  });

  it("defines free account limits separately from paid website limits", () => {
    expect(FREE_ACCOUNT_LIMITS).toMatchObject({
      draftWebsites: 6,
      totalDraftStorageMb: 50,
      complimentaryTrialDays: 1,
      complimentaryTrialPerAccount: 1,
      publishingRequiresOwnerApprovedTrialOrPaidPlan: true,
    });
  });

  it("does not return a plan for an unsupported template or duration", () => {
    expect(getCommercialPlan("unknown-template", 30)).toBeUndefined();
    expect(getCommercialPlan(COMMERCIAL_TEMPLATE_IDS.bioStudio, 14)).toBeUndefined();
    expect(getCommercialPlan(COMMERCIAL_TEMPLATE_IDS.gymMembershipManager, 7)).toBeUndefined();
    expect(getCommercialPlan(COMMERCIAL_TEMPLATE_IDS.gymMembershipManager, 365)).toBeUndefined();
  });
});
