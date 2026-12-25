import { describe, expect, it } from "vitest";
import {
  buildWhatsAppHref,
  getWhatsAppActionState,
  normalizeWhatsAppNumber,
} from "@/features/gym/whatsapp";

describe("gym WhatsApp communication availability", () => {
  it("allows general communication from day one when consent and number are valid", () => {
    expect(getWhatsAppActionState(true, "9876543210")).toEqual({
      enabled: true,
      reason: null,
    });
  });

  it("requires general consent regardless of membership status", () => {
    expect(getWhatsAppActionState(false, "9876543210")).toEqual({
      enabled: false,
      reason: "consent-required",
    });
  });

  it("keeps the action unavailable for invalid or non-mobile Indian numbers", () => {
    expect(getWhatsAppActionState(true, "123")).toEqual({
      enabled: false,
      reason: "invalid-number",
    });
    expect(getWhatsAppActionState(true, "1234567890")).toEqual({
      enabled: false,
      reason: "invalid-number",
    });
    expect(getWhatsAppActionState(true, "+91+9876543210")).toEqual({
      enabled: false,
      reason: "invalid-number",
    });
  });

  it("normalizes a ten-digit Indian number", () => {
    expect(normalizeWhatsAppNumber("98765 43210")).toBe("919876543210");
  });

  it("normalizes Indian national trunk prefixes consistently", () => {
    expect(normalizeWhatsAppNumber("09876543210")).toBe("919876543210");
    expect(normalizeWhatsAppNumber("+91 09876543210")).toBe("919876543210");
  });

  it("preserves a supplied international country code", () => {
    expect(normalizeWhatsAppNumber("+1 415 555 2671")).toBe("14155552671");
  });

  it("builds a manually opened WhatsApp URL with an encoded message", () => {
    expect(buildWhatsAppHref("9876543210", "Welcome, Rahul!")).toBe(
      "https://wa.me/919876543210?text=Welcome%2C%20Rahul!",
    );
  });

  it("does not build a WhatsApp URL for an invalid number", () => {
    expect(buildWhatsAppHref("123", "Hello")).toBe("");
  });
});
