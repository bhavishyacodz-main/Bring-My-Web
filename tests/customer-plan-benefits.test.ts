import { describe, expect, it } from "vitest";
import { getCustomerPlanBenefits } from "@/features/templates/customer-plan-benefits";

describe("customer-facing starting plan benefits", () => {
  it("describes BioStudio limits and WhatsApp contact without promising an inbox", () => {
    expect(getCustomerPlanBenefits({
      limits: {
        storageMb: 512, trafficGbPer30Days: 5, productsOrServices: 20,
        courses: null, faculty: null, enquiriesPer30Days: null,
        enquiriesMode: "whatsapp-based",
      },
    }, "business")).toEqual([
      "512 MB of image storage",
      "5 GB of visitor traffic per 30 days",
      "Up to 20 products or services",
      "Direct WhatsApp enquiries",
    ]);
  });

  it("describes SkillBridge courses, faculty and limited admission enquiries", () => {
    expect(getCustomerPlanBenefits({
      limits: {
        storageMb: 2048, trafficGbPer30Days: 10, productsOrServices: null,
        courses: 8, faculty: 4, enquiriesPer30Days: 100,
        enquiriesMode: "limited",
      },
    }, "education")).toEqual([
      "2 GB of image storage",
      "10 GB of visitor traffic per 30 days",
      "Up to 8 courses",
      "Up to 4 faculty profiles",
      "Up to 100 admission enquiries per 30 days",
    ]);
  });

  it("describes Gym Manager capabilities instead of generic product limits", () => {
    expect(getCustomerPlanBenefits({
      templateId: "tpl_gym_membership_manager_v1",
      limits: {
        storageMb: 100, trafficGbPer30Days: 5, productsOrServices: 50,
        courses: null, faculty: null, enquiriesPer30Days: null,
        enquiriesMode: "in-app",
      },
    }, "business")).toEqual([
      "Gym owner dashboard and private member records",
      "Payment confirmation and membership renewals",
      "QR-based member registration",
      "Membership expiry tracking and manual WhatsApp reminders",
      "100 MB of image storage",
      "5 GB of visitor traffic per 30 days",
      "In-app enquiry form",
    ]);
  });

  it("explains in-app enquiry handling for other eligible templates", () => {
    expect(getCustomerPlanBenefits({
      limits: {
        storageMb: 100, trafficGbPer30Days: 5, productsOrServices: 10,
        courses: null, faculty: null, enquiriesPer30Days: null,
        enquiriesMode: "in-app",
      },
    }, "business")).toContain("In-app enquiry form");
  });

});