import type { MetadataRoute } from "next";
import { getAppOrigin } from "@/server/auth/app-url";

export default function robots(): MetadataRoute.Robots {
  let origin: string;
  try {
    origin = getAppOrigin();
  } catch {
    return {
      rules: [{ userAgent: "*", disallow: ["/dashboard/", "/api/", "/login", "/signup"] }],
    };
  }

  return {
    rules: [{
      userAgent: "*",
      allow: ["/", "/s/"],
      disallow: ["/dashboard/", "/api/", "/login", "/signup"],
    }],
    sitemap: new URL("/sitemap.xml", origin).toString(),
    host: origin,
  };
}
