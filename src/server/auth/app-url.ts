import "server-only";

export function getAppOrigin(): string {
  // APP_URL is the explicit canonical origin. Render supplies
  // RENDER_EXTERNAL_URL automatically, so production OAuth callbacks remain
  // configured even when APP_URL was not added to the service. Local
  // development defaults to Next.js's standard port unless APP_URL overrides it.
  const configuredUrl =
    process.env.APP_URL?.trim() ||
    process.env.RENDER_EXTERNAL_URL?.trim() ||
    (process.env.NODE_ENV !== "production" ? "http://localhost:3000" : "");

  if (!configuredUrl) {
    throw new Error(
      "APP_URL or the hosting platform's external service URL must be configured for authentication redirects.",
    );
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(configuredUrl);
  } catch {
    throw new Error("The application URL must be a valid absolute URL.");
  }

  const isLocal = ["localhost", "127.0.0.1", "[::1]"].includes(parsedUrl.hostname);
  if (
    parsedUrl.protocol !== "https:" &&
    !(parsedUrl.protocol === "http:" && isLocal)
  ) {
    throw new Error("The application URL must use HTTPS outside local development.");
  }

  if (parsedUrl.username || parsedUrl.password) {
    throw new Error("The application URL must not contain credentials.");
  }

  if (parsedUrl.pathname !== "/" || parsedUrl.search || parsedUrl.hash) {
    throw new Error("The application URL must contain only the application origin.");
  }

  return parsedUrl.origin;
}
