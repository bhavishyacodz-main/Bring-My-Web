/**
 * Cookie-authenticated mutation routes must originate from this application.
 * Browsers send Origin on same-origin POST/PUT requests; reject missing, opaque,
 * malformed, and cross-origin values rather than relying on cookie defaults.
 */
export function isSameOriginRequest(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin || origin === "null") return false;

  try {
    const suppliedOrigin = new URL(origin);
    const requestOrigin = new URL(request.url).origin;
    return suppliedOrigin.origin === origin && suppliedOrigin.origin === requestOrigin;
  } catch {
    return false;
  }
}
