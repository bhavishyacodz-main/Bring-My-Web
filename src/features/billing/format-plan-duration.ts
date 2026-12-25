export function formatPlanDuration(durationDays: number): string {
  if (!Number.isSafeInteger(durationDays) || durationDays <= 0) return "duration unavailable";
  const standardDurations: Record<number, string> = {
    30: "1 month",
    90: "3 months",
    180: "6 months",
    365: "1 year",
  };
  return standardDurations[durationDays] ?? `${durationDays} days`;
}
