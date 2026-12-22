import type { Metadata } from "next";
import { isOwnerUserId, requireUser } from "@/server/auth/require-owner";
import { listSitesForUser } from "@/server/sites/list-sites";
import { WorkspaceSites } from "@/features/sites/workspace-sites";

export const metadata: Metadata = { title: "My Sites" };
export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await requireUser();
  const sites = await listSitesForUser(user.id);
  return <WorkspaceSites sites={sites} ownerId={user.id} ownerEmail={user.email ?? ""} isPlatformOwner={isOwnerUserId(user.id)} />;
}
