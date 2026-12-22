/** Presentation only: validation remains the caller's existing authoritative result. */
export function guidedAnswerFeedback(question, value, valid, touched) {
  if (!question) return null;
  const text = typeof value === "string" ? value : "";
  const contact = question.id === "contact";
  const invalid = Boolean(touched && !valid);
  const hint = contact
    ? "Include the country code, for example +91 followed by your number."
    : question.id === "name" ? "Use the name you want visitors to see."
    : question.id === "city" ? "Use the city or service area where your rental operates."
    : question.id === "pickup" ? "Choose a clear, recognisable handover point."
    : question.id === "policy" ? "Keep booking rules and pickup and return expectations clear."
    : "A short, clear introduction works best.";
  const message = !invalid ? "" : !text.trim()
    ? "Enter an answer to continue, or skip setup to edit later."
    : contact ? "Check the phone number format before continuing."
    : "Check your answer before continuing.";
  return { hint, message, invalid, count: contact ? null : `${text.length} / ${question.max}` };
}
