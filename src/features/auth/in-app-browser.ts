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
    "/sites",
    "/billing",
    "/enquiries",
  ];

  return appRoots.some((root) => pathname === root || pathname.startsWith(`${root}/`));
}
