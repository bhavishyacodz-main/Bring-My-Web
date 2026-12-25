import type { Metadata } from "next";
import { requireUser } from "@/server/auth/require-user";
import { isOwnerUserId } from "@/server/auth/require-owner";
import { listSitesForUser } from "@/server/sites/list-sites";
import { WorkspaceSites } from "@/features/sites/workspace-sites";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "My Sites" };
export const dynamic = "force-dynamic";

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ "password-updated"?: string }> }) {
  const { "password-updated": passwordUpdated } = await searchParams;
  const user = await requireUser();
  const sites = await listSitesForUser(user.id);
  const canRequestDeletion = user.app_metadata?.provider === "email" || Boolean(user.identities?.some(identity => identity.provider === "email"));
  const supabase = await createClient();
  const { data: unreadRows, error: unreadError } = await supabase
    .from("site_enquiries")
    .select("site_id")
    .eq("owner_id", user.id)
    .is("read_at", null)
    .is("archived_at", null);
  const unreadCounts = new Map<string, number>();
  if (!unreadError && Array.isArray(unreadRows)) {
    for (const row of unreadRows) {
      if (typeof row.site_id === "string") unreadCounts.set(row.site_id, (unreadCounts.get(row.site_id) ?? 0) + 1);
    }
  }
  const dashboardSites = sites.map(site => ({
    ...site,
    unreadEnquiryCount: unreadError ? undefined : unreadCounts.get(site.id) ?? 0,
  }));
  return (
    <>
      {passwordUpdated === "1" ? <p className="form-message form-success" role="status">Your password has been updated successfully.</p> : null}
      <WorkspaceSites sites={dashboardSites} ownerId={user.id} ownerEmail={user.email ?? ""} publicOrigin={process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || ""} canRequestDeletion={canRequestDeletion} isPlatformOwner={isOwnerUserId(user.id)} />
    </>
  );
}
