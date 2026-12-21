// A customer-supplied new-tab destination must not control its opener.
// Preserve other rel tokens (including noreferrer, nofollow and sponsored).
export function customerLinkRel(target, rel) {
  if (typeof target !== "string" || target.toLowerCase() !== "_blank") return rel;
  const tokens = typeof rel === "string" ? rel.split(/\s+/).filter(Boolean) : [];
  const safe = tokens.filter(token => !["opener", "noopener"].includes(token.toLowerCase()));
  return [...safe, "noopener"].join(" ");
}

// Validate the final navigation sink, even if a template already checked its input.
// Preserve ordinary relative paths, anchors and contact links. This is not a
// reputation check: a syntactically valid HTTPS destination can still be malicious.
export function safeCustomerHref(value, { httpsOnly = false, allowContact = true } = {}) {
  if (typeof value !== "string" || /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(value)) return "";
  const candidate = value.trim();
  if (!candidate) return "";
  const path = candidate.split(/[?#]/, 1)[0];
  if (path.includes("\\")) return "";
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(candidate)?.[1].toLowerCase();
  if (scheme && !["https", "http", "mailto", "tel"].includes(scheme)) return "";
  if (scheme === "http" && httpsOnly) return "";
  if ((scheme === "mailto" || scheme === "tel") && !allowContact) return "";
  // Reject ambiguous special-scheme spellings and network paths without an authority.
  if ((scheme === "https" || scheme === "http") && !/^https?:\/\/[^/]/i.test(candidate)) return "";
  if (candidate.startsWith("///")) return "";
  const authority = /^(?:https?:)?\/\/([^/?#]+)/i.exec(candidate)?.[1];
  if (authority?.includes("@")) return "";
  try {
    const url = new URL(candidate, "https://site-studio-link.invalid/");
    if (url.username || url.password) return "";
    if (url.protocol === "https:" || (!httpsOnly && url.protocol === "http:")) return candidate;
    if (allowContact && (url.protocol === "mailto:" || url.protocol === "tel:") && url.pathname) return candidate;
  } catch { /* Invalid destinations are inert. */ }
  return "";
}
