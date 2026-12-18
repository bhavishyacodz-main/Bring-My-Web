export const SKILL_FORM_PACKAGE = "tpl_skillbridge_education_v1";

export function getSkillFormFields(props = {}) {
  const showEmail = props.showEmail !== false;
  const showPhone = props.showPhone === true;
  return [
    { key: "name", visible: true, required: true },
    { key: "email", visible: showEmail, required: showEmail && !showPhone },
    { key: "phone", visible: showPhone, required: showPhone && !showEmail },
    { key: "message", visible: true, required: true }
  ];
}

export function skillFormPayload(values, props = {}) {
  const fields = getSkillFormFields(props);
  const input = Object.fromEntries(fields.map((field) => [field.key, field.visible ? String(values?.[field.key] || "").trim() : ""]));
  if (!input.name || input.name.length > 100) throw new TypeError("Please enter your name (up to 100 characters).");
  if (!input.message || input.message.length > 4000) throw new TypeError("Please enter a message (up to 4000 characters).");
  if (input.email && (input.email.length > 254 || !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(input.email))) throw new TypeError("Please enter a valid email address.");
  if (input.phone && !/^\\+?[0-9().\\-\\s]{5,30}$/.test(input.phone)) throw new TypeError("Please enter a valid phone number.");
  return input;
}
