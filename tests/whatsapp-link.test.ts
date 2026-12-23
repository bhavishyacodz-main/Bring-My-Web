import { describe, expect, it } from "vitest";
import { whatsappLink } from "@/lib/whatsapp-link.js";

describe("shared WhatsApp link generation", () => {
  it("normalizes a valid Indian mobile number", () => {
    expect(whatsappLink("98765 43210")).toBe(
      "https://wa.me/919876543210?text=Hi!%20I'd%20like%20to%20know%20more%20about%20your%20business.",
    );
  });

  it("preserves an explicit international country code", () => {
    expect(whatsappLink("+44 7700 900123")).toContain("https://wa.me/447700900123?text=");
  });

  it("includes product details in an encoded enquiry message", () => {
    expect(whatsappLink("9876543210", { title: "Blue & Gold", price: "₹499" })).toContain(
      "Hi!%20I'm%20interested%20in%20Blue%20%26%20Gold%20(%E2%82%B9499).%20Is%20it%20available%3F",
    );
  });

  it("rejects invalid or unsupported phone numbers", () => {
    expect(whatsappLink("123")).toBe("");
    expect(whatsappLink("0000000000")).toBe("");
    expect(whatsappLink("not a phone number")).toBe("");
  });
});
