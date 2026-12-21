/** Presentation only: validation remains the caller's existing authoritative result. */
export function guidedAnswerFeedback(question, value, valid, touched) {
  if (!question) return null;
  const text = typeof value === "string" ? value : "";
  const contact = question.id === "contact";
  const invalid = Boolean(touched && !valid);
  const hint = contact
    ? "Include the country code, for example +91 followed by your number."
    : question.id === "name" ? "Use the name you want visitors to see." : "A short, clear introduction works best.";
  const message = !invalid ? "" : !text.trim()
    ? "Enter an answer to continue, or skip setup to edit later."
    : contact ? "Check the phone number format before continuing."
    : "Check your answer before continuing.";
  return { hint, message, invalid, count: contact ? null : `${text.length} / ${question.max}` };
}
