import { describe, expect, it } from "vitest";
import { BIO_HISTORY_POP_TIMEOUT_MS, shouldBlockBioNavigation } from "@/site-studio/packages/bio-studio/useBioPanelNavigation.js";

describe("BioStudio panel navigation guards", () => {
  it("blocks panel navigation during a save or upload", () => {
    expect(shouldBlockBioNavigation({ enabled: true, busy: true, popping: false, cropping: false })).toBe(true);
  });

  it("blocks panel navigation while crop or history traversal is active", () => {
    expect(shouldBlockBioNavigation({ enabled: true, busy: false, popping: true, cropping: false })).toBe(true);
    expect(shouldBlockBioNavigation({ enabled: true, busy: false, popping: false, cropping: true })).toBe(true);
  });

  it("allows navigation only for an enabled, idle editor", () => {
    expect(shouldBlockBioNavigation({ enabled: true, busy: false, popping: false, cropping: false })).toBe(false);
    expect(shouldBlockBioNavigation({ enabled: false, busy: false, popping: false, cropping: false })).toBe(true);
  });

  it("uses a bounded history-pop recovery window", () => {
    expect(BIO_HISTORY_POP_TIMEOUT_MS).toBeGreaterThan(0);
    expect(BIO_HISTORY_POP_TIMEOUT_MS).toBeLessThanOrEqual(1500);
  });
});
