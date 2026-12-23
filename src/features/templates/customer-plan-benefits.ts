type CustomerPlan = {
  limits: {
    storageMb: number;
    trafficGbPer30Days: number;
    productsOrServices: number | null;
    courses: number | null;
    faculty: number | null;
    enquiriesPer30Days: number | null;
    enquiriesMode: "limited" | "whatsapp-based" | "in-app";
  };
};

export function getCustomerPlanBenefits(plan: CustomerPlan, category: "business" | "education"): string[] {
  const benefits: string[] = [];
  const { limits } = plan;
  if (Number.isFinite(limits.storageMb) && limits.storageMb > 0) {
    benefits.push(limits.storageMb >= 1024
      ? (limits.storageMb / 1024).toLocaleString("en-IN", { maximumFractionDigits: 1 }) + " GB of image storage"
      : limits.storageMb + " MB of image storage");
  }
  if (Number.isFinite(limits.trafficGbPer30Days) && limits.trafficGbPer30Days > 0) {
    benefits.push(limits.trafficGbPer30Days + " GB of visitor traffic per 30 days");
  }
  if (category === "education") {
    if (limits.courses !== null && limits.courses > 0) benefits.push("Up to " + limits.courses + " courses");
    if (limits.faculty !== null && limits.faculty > 0) benefits.push("Up to " + limits.faculty + " faculty profiles");
    if (limits.enquiriesMode === "limited" && limits.enquiriesPer30Days !== null && limits.enquiriesPer30Days > 0) {
      benefits.push("Up to " + limits.enquiriesPer30Days + " admission enquiries per 30 days");
    }
  } else if (limits.productsOrServices !== null && limits.productsOrServices > 0) {
    benefits.push("Up to " + limits.productsOrServices + " products or services");
  }
  if (limits.enquiriesMode === "whatsapp-based") benefits.push("Direct WhatsApp enquiries");
  return benefits;
}
