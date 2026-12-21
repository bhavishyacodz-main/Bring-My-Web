/**
 * Cookie-authenticated mutation routes must originate from this application.
 * APP_URL is the server-configured public application origin. Local loopback
 * origins are accepted only in development when both request and Origin match. Using it avoids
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

    // Local browser development uses a loopback origin even when APP_URL is
    // configured for the deployed application. Keep this exception strictly
    // inside Next development mode and require the request itself to be loopback.
    const isLoopback = (hostname: string) => hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
    if (process.env.NODE_ENV === "development" && isLoopback(suppliedOrigin.hostname)) {
      const requestUrl = new URL(request.url);
      // Next's development server can expose its wildcard bind address in
      // the internal Request URL even though the browser correctly uses localhost.
      const isLocalRequestHost = isLoopback(requestUrl.hostname) || requestUrl.hostname === "0.0.0.0";
      const sameLocalTransport =
        requestUrl.protocol === suppliedOrigin.protocol &&
        requestUrl.port === suppliedOrigin.port &&
        isLocalRequestHost;
      return sameLocalTransport;
    }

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
