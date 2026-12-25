export type InAppBrowser = {
  app: "instagram" | "facebook";
  platform: "android" | "ios" | "other";
};

export function detectInAppBrowser(userAgent: string): InAppBrowser | null {
  const app = /Instagram/i.test(userAgent)
    ? "instagram"
    : /FBAN|FBAV|FB_IAB|FBIOS|FBSS/i.test(userAgent)
      ? "facebook"
      : null;

  if (!app) return null;

  const platform = /Android/i.test(userAgent)
    ? "android"
    : /iPhone|iPad|iPod/i.test(userAgent)
      ? "ios"
      : "other";

  return { app, platform };
}

export function isBringMyWebAppPath(pathname: string): boolean {
  if (pathname === "/") return true;

  const appRoots = [
    "/login",
    "/signup",
    "/forgot-password",
    "/update-password",
    "/dashboard",
    "/templates",
    "/studio",
    "/creative-studio",
    "/editor",
    "/billing",
    "/enquiries",
  ];

  if (appRoots.some((root) => pathname === root || pathname.startsWith(`${root}/`))) {
    return true;
  }

  // Keep public customer-site URLs out of this experience. Only the explicit
  // site-management/editor paths are eligible for the browser recommendation.
  return pathname === "/sites"
    || pathname === "/sites/new"
    || /^\/sites\/[^/]+\/(edit|editor|studio)(\/|$)/.test(pathname);
}
