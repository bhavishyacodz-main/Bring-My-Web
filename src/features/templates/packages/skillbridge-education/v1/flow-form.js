export const SKILL_FORM_PACKAGE = "tpl_skillbridge_education_v1";

export function getSkillFormFields(props = {}) {
  const showPhone = props.showPhone === true;
  // Keep one reachable contact route: email is the safe fallback when phone is hidden.
  const showEmail = props.showEmail !== false || !showPhone;
  return [
    { key: "name", visible: true, required: props.nameRequired !== false },
    { key: "email", visible: showEmail, required: showEmail && !showPhone },
    { key: "phone", visible: showPhone, required: showPhone && !showEmail },
    { key: "message", visible: true, required: props.messageRequired !== false }
  ];
}

export function skillFormPayload(values, props = {}) {
  const fields = getSkillFormFields(props);
  const input = Object.fromEntries(fields.map((field) => [field.key, field.visible ? String(values?.[field.key] || "").trim() : ""]));
  const nameField = fields.find((field) => field.key === "name");
  const emailField = fields.find((field) => field.key === "email");
  const phoneField = fields.find((field) => field.key === "phone");
  const messageField = fields.find((field) => field.key === "message");
  if (nameField.required && !input.name) throw new TypeError("Please enter your name.");
  if (input.name.length > 100) throw new TypeError("Please enter your name (up to 100 characters).");
  if (emailField.required && !input.email) throw new TypeError("Please enter your email address.");
  if (phoneField.required && !input.phone) throw new TypeError("Please enter your phone number.");
  if (!input.email && !input.phone) throw new TypeError("Please provide an email address or phone number.");
  if (messageField.required && !input.message) throw new TypeError("Please enter a message.");
  if (input.message.length > 4000) throw new TypeError("Please enter a message (up to 4000 characters).");
  if (input.email && (input.email.length > 254 || !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(input.email))) throw new TypeError("Please enter a valid email address.");
  if (input.phone) {
    const phoneDigits = input.phone.replace(/\\D/g, "");
    if (!/^\\+?[0-9().\\-\\s]+$/.test(input.phone) || phoneDigits.length < 5 || phoneDigits.length > 15) {
      throw new TypeError("Please enter a valid phone number.");
    }
  }
  return input;
}
