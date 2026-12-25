import { describe, expect, it } from "vitest";
import { getTemplateTrialStatus } from "@/features/templates/template-trial-status";
describe("gallery trial status", () => {
  const base = { trialHistoryAvailable: true, firstPublicationHistoryAvailable: true, hasRedemption: false, hasFirstPublication: false, activeTrial: false, expiredTrial: false };
  it("requires both authoritative histories before advertising eligibility", () => {
    expect(getTemplateTrialStatus(base)).toBe("eligible");
    expect(getTemplateTrialStatus({ ...base, trialHistoryAvailable: false })).toBe("unavailable");
    expect(getTemplateTrialStatus({ ...base, firstPublicationHistoryAvailable: false })).toBe("unavailable");
  });
  it("never reopens a trial after redemption or first publication", () => {
    expect(getTemplateTrialStatus({ ...base, hasRedemption: true })).toBe("used");
    expect(getTemplateTrialStatus({ ...base, hasFirstPublication: true })).toBe("used");
  });
  it("recognizes an active redemption", () => expect(getTemplateTrialStatus({ ...base, hasRedemption: true, activeTrial: true })).toBe("active"));
  it("distinguishes an expired trial from a trial that has never been activated", () => {
    expect(getTemplateTrialStatus({ ...base, hasRedemption: true, expiredTrial: true })).toBe("expired");
    expect(getTemplateTrialStatus({ ...base, hasRedemption: true, expiredTrial: false })).toBe("used");
  });
});
