/**
 * Mirror the public submit_site_enquiry RPC's contact requirements before
 * sending a request. The database remains the authoritative validator.
 */
export function validateEnquiryContact({ email = "", phone = "", phoneRequired = false } = {}) {
  const normalizedEmail = String(email || "").trim();
  const normalizedPhone = String(phone || "").trim();

  if (phoneRequired && !normalizedPhone) {
    return "Please add a phone number so the business can contact you.";
  }
  if (normalizedPhone && (normalizedPhone.length < 7 || normalizedPhone.length > 30)) {
    return "Please enter a phone number between 7 and 30 characters.";
  }
  if (!normalizedEmail && !normalizedPhone) {
    return "Please provide an email address or phone number so the business can reply.";
  }
  return "";
}
