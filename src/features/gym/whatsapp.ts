export type WhatsAppActionState = {
  enabled: boolean;
  reason: "consent-required" | "invalid-number" | null;
};

export function normalizeWhatsAppNumber(phone: string): string | null {
  const digits = phone.replace(/\\D/g, "");
  const normalized = digits.length === 10 ? "91" + digits : digits;
  return /^[1-9][0-9]{7,14}$/.test(normalized) ? normalized : null;
}

export function getWhatsAppActionState(
  hasGeneralConsent: boolean,
  phone: string,
): WhatsAppActionState {
  if (!hasGeneralConsent) return { enabled: false, reason: "consent-required" };
  if (!normalizeWhatsAppNumber(phone)) return { enabled: false, reason: "invalid-number" };
  return { enabled: true, reason: null };
}

export function buildWhatsAppHref(phone: string, message: string): string {
  const number = normalizeWhatsAppNumber(phone);
  return number ? "https://wa.me/" + number + "?text=" + encodeURIComponent(message) : "";
}
