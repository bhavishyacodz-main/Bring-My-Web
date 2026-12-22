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

  const isLocal = ["localhost", "127.0.0.1", "[::1]"].includes(parsedUrl.hostname);
  if (
    parsedUrl.protocol !== "https:" &&
    !(parsedUrl.protocol === "http:" && isLocal)
  ) {
    throw new Error("APP_URL must use HTTPS outside local development.");
  }

  if (parsedUrl.username || parsedUrl.password) {
    throw new Error("APP_URL must not contain credentials.");
  }

  if (parsedUrl.pathname !== "/" || parsedUrl.search || parsedUrl.hash) {
    throw new Error("APP_URL must contain only the application origin.");
  }

  return parsedUrl.origin;
}
