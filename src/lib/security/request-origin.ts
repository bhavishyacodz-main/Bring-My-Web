/**
 * Cookie-authenticated mutation routes must originate from this application.
 * APP_URL is the explicit public origin. On Render, RENDER_EXTERNAL_URL is the
 * platform-provided canonical origin when APP_URL has not been configured.
 * Local loopback origins are accepted only in development when both request and Origin match.
 */
export function isSameOriginRequest(
  request: Request,
  applicationUrl: string | undefined = process.env.APP_URL?.trim() || process.env.RENDER_EXTERNAL_URL?.trim() || undefined,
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
    // configured by either the app or its hosting platform. A malformed
    // configured URL must fail closed.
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
