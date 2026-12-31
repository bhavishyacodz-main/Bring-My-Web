export function toPublicEnquiryPayload(payload: Record<string, unknown>) {
  return {
    name: payload.name ?? payload.sender_name ?? "",
    email: payload.email ?? payload.sender_email ?? "",
    phone: payload.phone ?? payload.sender_phone ?? "",
    message: payload.message ?? "",
    consent: payload.consent === true,
    website: typeof payload.website === "string" ? payload.website : "",
    ...(typeof payload.formId === "string" ? {formId:payload.formId,answers:payload.answers} : {}),
  };
}
