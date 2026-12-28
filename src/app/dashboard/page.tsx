import type { Metadata } from "next";
import { requireUser } from "@/server/auth/require-user";
import { isOwnerUserId } from "@/server/auth/require-owner";
import { getAccountRecoveryMethod } from "@/server/auth/recovery-method";
import { listSitesForUser } from "@/server/sites/list-sites";
import { WorkspaceSites } from "@/features/sites/workspace-sites";

export const metadata: Metadata = { title: "My Sites" };
export const dynamic = "force-dynamic";

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ "password-updated"?: string | string[]; "deletion-recovery"?: string | string[]; "deletion-error"?: string | string[] }> }) {
  const query = await searchParams;
  const passwordUpdated = query["password-updated"];
  const user = await requireUser();
  const sites = await listSitesForUser(user.id);
  const recoveryMethod = getAccountRecoveryMethod(user);
  const deletionRecovery = typeof query["deletion-recovery"] === "string" ? query["deletion-recovery"] : "";
  const deletionError = typeof query["deletion-error"] === "string" ? query["deletion-error"] : "";
  const deletionRecoveryMessage = deletionError === "verification_expired"
    ? "Google verification expired or could not be confirmed. Start a new verification attempt; no deletion change was made."
    : deletionError === "verification_unavailable"
      ? "Google verification is temporarily unavailable. Your website was not changed. Please retry when the service is available."
      : deletionError === "provider_cancelled"
        ? "Google verification was cancelled. Your website was not changed."
        : deletionError === "operation_unavailable"
          ? "Verification completed, but the website change could not be confirmed. Refresh My Sites before retrying so you can check the current status."
          : "The website recovery action could not be confirmed. Refresh My Sites and check the current status before retrying.";
  return (
    <>
      {passwordUpdated === "1" ? <p className="form-message form-success" role="status">Your password has been updated successfully.</p> : null}
      {deletionRecovery === "requested" ? <p className="form-message form-success" role="status">Deletion request submitted. Your website is temporarily offline, and its data remains stored.</p> : null}
      {deletionRecovery === "restored" ? <p className="form-message form-success" role="status">Website restored. You can edit your website again.</p> : null}
      {deletionRecovery === "failed" ? <p className="form-message form-error" role="alert">{deletionRecoveryMessage}</p> : null}
      <WorkspaceSites sites={sites} ownerId={user.id} ownerEmail={user.email ?? ""} publicOrigin={process.env.APP_URL?.trim() || process.env.NEXT_PUBLIC_APP_URL?.trim() || process.env.RENDER_EXTERNAL_URL?.trim() || ""} recoveryMethod={recoveryMethod} isPlatformOwner={isOwnerUserId(user.id)} />
    </>
  );
}
