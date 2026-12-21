// Only the existing approved contact fields may request browser autofill.
// An untrusted form definition cannot explicitly request password, OTP or card data.
// Browsers may use their own heuristics; this is not a complete phishing detector.
const approvedHints = new Map([
  ["full_name:text", "name"],
  ["customer_name:text", "name"],
  ["email:email", "email"],
  ["phone:phone", "tel"],
  ["company_name:text", "organization"],
  ["service_address:text", "street-address"]
]);

export function safePublicFormAutocomplete(field) {
  if (!field || typeof field.fieldId !== "string" || typeof field.type !== "string") return "off";
  const approved = approvedHints.get(field.fieldId + ":" + field.type);
  return approved && field.display?.autocomplete === approved ? approved : "off";
}
