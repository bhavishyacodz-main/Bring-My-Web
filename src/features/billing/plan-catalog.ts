export const COMMERCIAL_TEMPLATE_IDS = {
  bioStudio: "tpl_biostudio_v1",
  skillBridge: "tpl_skillbridge_education_v1",
  rentAnything: "tpl_rentanything_auto_v1",
  gymMembershipManager: "tpl_gym_membership_manager_v1",
} as const;

export type CommercialTemplateId = (typeof COMMERCIAL_TEMPLATE_IDS)[keyof typeof COMMERCIAL_TEMPLATE_IDS];
export type PlanDurationDays = 7 | 30 | 90 | 180 | 365;

export type CommercialPlan = Readonly<{
  id: `${CommercialTemplateId}:${PlanDurationDays}`;
  templateId: CommercialTemplateId;
  durationDays: PlanDurationDays;
  priceInr: number;
  limits: Readonly<{
    storageMb: number;
    trafficGbPer30Days: number;
    productsOrServices?: number;
    courses?: number;
    faculty?: number;
    vehicles?: number;
    drivers?: number;
    enquiriesPer30Days: number | "whatsapp-based" | "in-app";
    bookingRequestsPer30Days?: number;
  }>;
  support: "standard" | "priority";
  hostingAndHttps: true;
}>;

export const FREE_ACCOUNT_LIMITS = Object.freeze({
  draftWebsites: 6,
  totalDraftStorageMb: 50,
  publishingRequiresOwnerApprovedTrialOrPaidPlan: true,
  complimentaryTrialDays: 1,
  complimentaryTrialPerAccount: 1,
});

const templateDefinitions: Record<CommercialTemplateId, {
  durations: readonly PlanDurationDays[];
  prices: readonly number[];
  limits: CommercialPlan["limits"];
  support: CommercialPlan["support"];
}> = {
  [COMMERCIAL_TEMPLATE_IDS.bioStudio]: {
    durations: [7, 30, 90, 180, 365],
    prices: [79, 199, 499, 899, 1499],
    limits: { storageMb: 100, trafficGbPer30Days: 5, productsOrServices: 50, enquiriesPer30Days: "whatsapp-based" },
    support: "standard",
  },
  [COMMERCIAL_TEMPLATE_IDS.skillBridge]: {
    durations: [7, 30, 90, 180, 365],
    prices: [129, 349, 899, 1599, 2799],
    limits: { storageMb: 250, trafficGbPer30Days: 10, courses: 30, faculty: 20, enquiriesPer30Days: 500 },
    support: "standard",
  },
  [COMMERCIAL_TEMPLATE_IDS.rentAnything]: {
    durations: [7, 30, 90, 180, 365],
    prices: [199, 599, 1499, 2699, 4999],
    limits: { storageMb: 500, trafficGbPer30Days: 20, vehicles: 30, drivers: 20, enquiriesPer30Days: 1000, bookingRequestsPer30Days: 300 },
    support: "priority",
  },
  [COMMERCIAL_TEMPLATE_IDS.gymMembershipManager]: {
    durations: [30, 90, 180],
    prices: [299, 499, 749],
    limits: { storageMb: 100, trafficGbPer30Days: 5, productsOrServices: 50, enquiriesPer30Days: "whatsapp-based" },
    support: "standard",
  },
};

function makePlan(templateId: CommercialTemplateId, durationDays: PlanDurationDays, index: number): CommercialPlan {
  const definition = templateDefinitions[templateId];
  return Object.freeze({
    id: `${templateId}:${durationDays}`,
    templateId,
    durationDays,
    priceInr: definition.prices[index],
    limits: Object.freeze({ ...definition.limits }),
    support: definition.support,
    hostingAndHttps: true as const,
  });
}

export const COMMERCIAL_PLANS: readonly CommercialPlan[] = Object.freeze(
  (Object.keys(templateDefinitions) as CommercialTemplateId[]).flatMap((templateId) =>
    templateDefinitions[templateId].durations.map((duration, index) => makePlan(templateId, duration, index)),
  ),
);

export function getCommercialPlan(templateId: string, durationDays: number): CommercialPlan | undefined {
  return COMMERCIAL_PLANS.find((plan) => plan.templateId === templateId && plan.durationDays === durationDays);
}

export function listCommercialPlansForTemplate(templateId: string): readonly CommercialPlan[] {
  return COMMERCIAL_PLANS.filter((plan) => plan.templateId === templateId);
}
