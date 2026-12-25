import type { Metadata } from "next";
import { requireUser } from "@/server/auth/require-user";
import { isOwnerUserId } from "@/server/auth/require-owner";
import { listSitesForUser } from "@/server/sites/list-sites";
import { WorkspaceSites } from "@/features/sites/workspace-sites";

export const metadata: Metadata = { title: "My Sites" };
export const dynamic = "force-dynamic";

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ "password-updated"?: string }> }) {
  const { "password-updated": passwordUpdated } = await searchParams;
  const user = await requireUser();
  const sites = await listSitesForUser(user.id);
  return (
    <>
      {passwordUpdated === "1" ? <p className="form-message form-success" role="status">Your password has been updated successfully.</p> : null}
      <WorkspaceSites sites={sites} ownerId={user.id} ownerEmail={user.email ?? ""} publicOrigin={process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || ""} isPlatformOwner={isOwnerUserId(user.id)} />
    </>
  );
}
