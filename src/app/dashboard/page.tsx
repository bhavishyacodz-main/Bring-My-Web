import type { Metadata } from "next";
import { requireUser } from "@/server/auth/require-user";
import { listSitesForUser } from "@/server/sites/list-sites";
import { WorkspaceSites } from "@/features/sites/workspace-sites";
import { SiteDeletionStatusSync } from "@/features/sites/site-deletion-status-sync";

export const metadata: Metadata = { title: "My Sites" };
export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await requireUser();
  const sites = await listSitesForUser(user.id);
  return <><SiteDeletionStatusSync /><WorkspaceSites sites={sites} ownerId={user.id} ownerEmail={user.email ?? ""} /></>;
}
