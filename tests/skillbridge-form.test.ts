import { describe, expect, it } from "vitest";
import { getSkillFormFields, skillFormPayload } from "../src/features/templates/packages/skillbridge-education/v1/flow-form.js";

describe("SkillBridge enquiry form contract", () => {
  it("keeps email available when both contact methods are configured off", () => {
    const fields = getSkillFormFields({ showEmail: false, showPhone: false });
    expect(fields.find((field) => field.key === "email")).toEqual({
      key: "email",
      visible: true,
      required: true,
    });
    expect(fields.find((field) => field.key === "phone")?.visible).toBe(false);
  });

  it("requires phone when it is the only configured contact route", () => {
    const fields = getSkillFormFields({ showEmail: false, showPhone: true });
    expect(fields.find((field) => field.key === "email")?.visible).toBe(false);
    expect(fields.find((field) => field.key === "phone")).toEqual({
      key: "phone",
      visible: true,
      required: true,
    });
  });

  it("trims visible values and clears values for hidden fields", () => {
    expect(skillFormPayload(
      { name: "  Asha  ", email: "  asha@example.com ", phone: "99999 11111", message: "  Hello  " },
      { showEmail: true, showPhone: false },
    )).toEqual({
      name: "Asha",
      email: "asha@example.com",
      phone: "",
      message: "Hello",
    });
  });

  it("requires at least one usable contact route when both are optional", () => {
    expect(() => skillFormPayload(
      { name: "Asha", email: "", phone: "", message: "Hello" },
      { showEmail: true, showPhone: true },
    )).toThrow("Please provide an email address or phone number.");
  });

  it("accepts a formatted international phone number with 5 to 15 digits", () => {
    expect(skillFormPayload(
      { name: "Asha", email: "", phone: "+91 (99999) 11111", message: "Hello" },
      { showEmail: false, showPhone: true },
    ).phone).toBe("+91 (99999) 11111");
  });

  it.each([".....", "-----", "()", "+", "1234", "1234567890123456"])(
    "rejects malformed or out-of-range phone numbers: %s",
    (phone) => {
      expect(() => skillFormPayload(
        { name: "Asha", email: "", phone, message: "Hello" },
        { showEmail: false, showPhone: true },
      )).toThrow("Please enter a valid phone number.");
    },
  );

  it("rejects invalid email addresses", () => {
    expect(() => skillFormPayload(
      { name: "Asha", email: "not-an-email", phone: "", message: "Hello" },
      { showEmail: true, showPhone: false },
    )).toThrow("Please enter a valid email address.");
  });
});
