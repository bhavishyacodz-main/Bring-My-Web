/**
 * Portable customer-link contract v1.
 *
 * Deliberately narrower than WHATWG URL parsing so PostgreSQL can implement
 * exactly the same acceptance rules without a URL parser extension.
 * Test vectors: tests/fixtures/customer-url-v1.json.
 */
const DNS_LABEL = "[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?";
const DNS_HOST = DNS_LABEL + "(?:\\." + DNS_LABEL + ")+";
const URL_SUFFIX = "(?:[/?#][A-Za-z0-9._~!$&'()*+,;=:@%/?#-]*)?";

function hasValidPercentEncoding(value: string): boolean {
  return !/%(?![0-9A-Fa-f]{2})/.test(value);
}

function hasValidPort(value: string): boolean {
  const authority = /^https:\/\/([^/?#]+)/i.exec(value)?.[1];
  if (!authority) return false;
  const match = /:(\d+)$/.exec(authority);
  if (!match) return true;
  const port = Number(match[1]);
  return Number.isInteger(port) && port >= 1 && port <= 65535;
}

/** Returns true only for destinations accepted by the shared customer-link contract. */
export function isSafeCustomerUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (value === "") return true;
  if (value !== value.trim() || /[\u0000-\u0020\u007f\\]/.test(value)) return false;

  if (/^#sec_[A-Za-z0-9_-]{1,80}$/i.test(value)) return true;

  const httpsPattern = new RegExp("^https://" + DNS_HOST + "(?::[0-9]{1,5})?" + URL_SUFFIX + "$", "i");
  if (httpsPattern.test(value)) {\n    const authority = /^https:\\/\\/([^/?#]+)/i.exec(value)?.[1] ?? "";\n    const host = authority.replace(/:[0-9]+$/, "");\n    if (/^(?:[0-9]{1,3}\\.){3}[0-9]{1,3}$/.test(host)) return false;\n    return hasValidPercentEncoding(value) && hasValidPort(value);\n  }

  const mailtoPattern = new RegExp("^mailto:[A-Za-z0-9.!#$%&'*+/=?^_{|}~-]+@" + DNS_HOST + "$", "i");
  if (mailtoPattern.test(value)) return true;

  return /^tel:\+?[0-9(). -]{5,24}$/i.test(value);
}

/** Safe href or caller-selected inert fallback; does not normalize user input. */
export function safeCustomerHref(value: unknown, fallback = ""): string {
  return isSafeCustomerUrl(value) ? value : fallback;
}
