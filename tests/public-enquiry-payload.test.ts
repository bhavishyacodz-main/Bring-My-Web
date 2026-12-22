import { describe, expect, it } from "vitest";
import { toPublicEnquiryPayload } from "@/features/templates/public-enquiry-payload";

describe("published enquiry request contract", () => {
  it("adapts SkillBridge renderer field names to the public enquiry API", () => {
    expect(toPublicEnquiryPayload({
      sender_name: "Student Name",
      sender_email: "student@example.test",
      sender_phone: "+919876543210",
      message: "Please send course details.",
      consent: true,
      website: "",
    })).toEqual({
      name: "Student Name",
      email: "student@example.test",
      phone: "+919876543210",
      message: "Please send course details.",
      consent: true,
      website: "",
    });
  });

  it("keeps the universal form payload contract and drops unrelated fields", () => {
    expect(toPublicEnquiryPayload({
      name: "Parent Name",
      email: "parent@example.test",
      phone: "",
      message: "Admission enquiry",
      consent: true,
      website: "",
      unexpected: "must not be forwarded",
    })).toEqual({
      name: "Parent Name",
      email: "parent@example.test",
      phone: "",
      message: "Admission enquiry",
      consent: true,
      website: "",
    });
  });
});
