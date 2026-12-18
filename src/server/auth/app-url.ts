import "server-only";

export function getAppOrigin(): string {
  const configuredUrl = process.env.APP_URL;

  if (!configuredUrl) {
    throw new Error("APP_URL must be configured for authentication redirects.");
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(configuredUrl);
  } catch {
    throw new Error("APP_URL must be a valid absolute URL.");
  }

  const isLocal = parsedUrl.hostname === "localhost" || parsedUrl.hostname === "127.0.0.1";
  if (parsedUrl.protocol !== "https:" && !isLocal) {
    throw new Error("APP_URL must use HTTPS outside local development.");
  }

  if (parsedUrl.pathname !== "/" || parsedUrl.search || parsedUrl.hash) {
    throw new Error("APP_URL must contain only the application origin.");
  }

  return parsedUrl.origin;
}
