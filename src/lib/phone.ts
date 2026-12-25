const PHONE_ALLOWED = /^[+0-9().\s-]+$/;
const PHONE_E164 = /^\+[1-9][0-9]{7,14}$/;

/** Return a canonical E.164 number, or null for unsupported/invalid input. */
export function normalizePhoneNumber(value: string): string | null {
  const input = value.trim();
  if (!input || !PHONE_ALLOWED.test(input) ||
      (input.includes("+") && (!input.startsWith("+") || (input.match(/\+/g) ?? []).length !== 1))) return null;
  const digits = input.replace(/\D/g, "");
  let canonicalDigits: string;
  if (digits.length === 10) canonicalDigits = "91" + digits;
  else if (digits.length === 11 && digits.startsWith("0")) canonicalDigits = "91" + digits.slice(1);
  else if (digits.length === 13 && digits.startsWith("910")) canonicalDigits = "91" + digits.slice(3);
  else if (digits.length === 12 && digits.startsWith("91")) canonicalDigits = digits;
  else if (input.startsWith("+") && digits.length >= 8 && digits.length <= 15) canonicalDigits = digits;
  else return null;
  const normalized = "+" + canonicalDigits;
  if (!PHONE_E164.test(normalized)) return null;
  if (canonicalDigits.startsWith("91") && !/^[6-9][0-9]{9}$/.test(canonicalDigits.slice(2))) return null;
  return normalized;
}
