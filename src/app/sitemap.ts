import type { MetadataRoute } from "next";
import { createPublicSupabaseClient } from "@/server/sites/public-supabase-client";
import { getAppOrigin } from "@/server/auth/app-url";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type SitemapRow = { site_id?: unknown; public_slug?: unknown; last_modified?: unknown };

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  let origin: string;
  try {
    origin = getAppOrigin();
  } catch {
    return [];
  }

  const supabase = createPublicSupabaseClient();
  const { data, error } = await supabase.rpc("get_public_site_sitemap");
  if (error || !Array.isArray(data)) return [];

  return (data as SitemapRow[]).flatMap((row) => {
    if (typeof row.site_id !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(row.site_id) ||
        typeof row.public_slug !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(row.public_slug)) {
      return [];
    }
    const lastModified = typeof row.last_modified === "string" && Number.isFinite(Date.parse(row.last_modified))
      ? new Date(row.last_modified)
      : undefined;
    return [{
      url: new URL("/s/" + encodeURIComponent(row.public_slug), origin).toString(),
      ...(lastModified ? { lastModified } : {}),
      changeFrequency: "weekly" as const,
      priority: 0.7,
    }];
  });
}
