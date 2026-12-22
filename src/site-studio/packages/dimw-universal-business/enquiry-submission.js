/**
 * Adapts the native DIMW enquiry form to the established submit_site_enquiry
 * RPC contract. Keep this boundary in the frontend; do not weaken the RPC.
 */
export function buildDimwEnquiryPayload(values = {}) {
  const sender_name = String(values.name || "").trim();
  const sender_email = String(values.email || "").trim();
  const sender_phone = String(values.phone || "").trim();
  const message = String(values.message || "").trim();

  if (!sender_name) throw new TypeError("Please enter your name.");
  if (!message) throw new TypeError("Please enter a message.");
  if (!sender_email && !sender_phone) {
    throw new TypeError("Please provide an email address or phone number so the business can reply.");
  }

  return { sender_name, sender_email, sender_phone, message };
}

/**
 * Older saved documents may still contain both visibility flags set to false.
 * Keep those pages usable and compliant with the RPC by exposing email as the
 * safe fallback contact method rather than rendering a guaranteed-failing form.
 */
export function getDimwEnquiryContactVisibility(props = {}) {
  const showEmail = props.showEmail === true;
  const showPhone = props.showPhone === true;
  if (!showEmail && !showPhone) return { showEmail: true, showPhone: false };
  return { showEmail, showPhone };
}
