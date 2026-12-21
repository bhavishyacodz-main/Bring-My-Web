/**
 * Cookie-authenticated mutation routes must originate from this application.
 * APP_URL is the server-configured public application origin. Using it avoids
 * comparing a browser origin with an internal host rewritten by a dev server
 * or reverse proxy, while keeping the allowlist independent of request headers.
 */
export function isSameOriginRequest(
  request: Request,
  applicationUrl: string | undefined = process.env.APP_URL,
): boolean {
  const origin = request.headers.get("origin");
  if (!origin || origin === "null") return false;

  try {
    const suppliedOrigin = new URL(origin);
    if (suppliedOrigin.origin !== origin) return false;

    // Fall back to the request URL only when no canonical application URL is
    // configured. A configured but invalid APP_URL must fail closed.
    let expectedOrigin: string;
    if (applicationUrl === undefined) {
      expectedOrigin = new URL(request.url).origin;
    } else {
      const configuredUrl = new URL(applicationUrl);
      if (
        (configuredUrl.protocol !== "http:" && configuredUrl.protocol !== "https:") ||
        configuredUrl.username ||
        configuredUrl.password ||
        configuredUrl.pathname !== "/" ||
        configuredUrl.search ||
        configuredUrl.hash
      ) {
        return false;
      }
      expectedOrigin = configuredUrl.origin;
    }

    return suppliedOrigin.origin === expectedOrigin;
  } catch {
    return false;
  }
}
