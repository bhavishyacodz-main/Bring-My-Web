export type TemplateTrialStatus = "unavailable" | "active" | "expired" | "used" | "eligible";

export function getTemplateTrialStatus(input: {
  trialHistoryAvailable: boolean;
  firstPublicationHistoryAvailable: boolean;
  hasRedemption: boolean;
  hasFirstPublication: boolean;
  activeTrial: boolean;
  expiredTrial: boolean;
}): TemplateTrialStatus {
  if (!input.trialHistoryAvailable || !input.firstPublicationHistoryAvailable) return "unavailable";
  if (input.activeTrial) return "active";
  if (input.hasRedemption && input.expiredTrial) return "expired";
  if (input.hasRedemption || input.hasFirstPublication) return "used";
  return "eligible";
}
