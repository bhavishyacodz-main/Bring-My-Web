import type { Metadata } from "next";
import { requireUser } from "@/server/auth/require-user";
import { isOwnerUserId } from "@/server/auth/require-owner";
import { getAccountRecoveryMethod } from "@/server/auth/recovery-method";
import { listSitesForUser } from "@/server/sites/list-sites";
import { WorkspaceSites } from "@/features/sites/workspace-sites";

export const metadata: Metadata = { title: "My Sites" };
export const dynamic = "force-dynamic";

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ "password-updated"?: string | string[]; "deletion-recovery"?: string | string[] }> }) {
  const query = await searchParams;
  const passwordUpdated = query["password-updated"];
  const user = await requireUser();
  const sites = await listSitesForUser(user.id);
  const recoveryMethod = getAccountRecoveryMethod(user);
  // Unread enquiry counts are included in the owner-scoped overview RPC.
  // Missing counts remain undefined rather than being misreported as zero.
  const dashboardSites = sites;
  const deletionRecovery = typeof query["deletion-recovery"] === "string" ? query["deletion-recovery"] : "";
  return (
    <>
      {passwordUpdated === "1" ? <p className="form-message form-success" role="status">Your password has been updated successfully.</p> : null}
      {deletionRecovery === "requested" ? <p className="form-message form-success" role="status">Deletion request submitted. Your website is temporarily offline, and its data remains stored.</p> : null}
      {deletionRecovery === "restored" ? <p className="form-message form-success" role="status">Website restored. You can edit your website again.</p> : null}
      {deletionRecovery === "failed" ? <p className="form-message form-error" role="alert">Google verification succeeded, but the website recovery action could not be confirmed. Refresh My Sites and try again.</p> : null}
      <WorkspaceSites sites={dashboardSites} ownerId={user.id} ownerEmail={user.email ?? ""} publicOrigin={process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || ""} recoveryMethod={recoveryMethod} isPlatformOwner={isOwnerUserId(user.id)} />
    </>
  );
}
