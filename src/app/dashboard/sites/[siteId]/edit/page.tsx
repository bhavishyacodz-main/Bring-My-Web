import type { Metadata } from "next";
import { notFound } from "next/navigation";
import OriginalEditorWorkspace from "@/features/templates/original-editor-workspace";
import { SitePublicId } from "@/features/sites/site-public-id";
import "@/site-studio/editor/editor-styles";
import { getSiteDraftForUser } from "@/server/sites/get-site-draft";
import { requireUser } from "@/server/auth/require-user";
import { getAccountRecoveryMethod } from "@/server/auth/recovery-method";
import { getSiteDeletionRequestForUser } from "@/server/sites/site-deletion";
import { SiteDeletionRecovery } from "@/features/sites/site-deletion-recovery";
import { SiteDeletionStatusSync } from "@/features/sites/site-deletion-status-sync";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Edit website" };

export default async function EditWebsitePage({
  params,
  searchParams,
}: {
  params: Promise<{ siteId: string }>;
  searchParams: Promise<{ returnTo?: string | string[] }>;
}) {
  const { siteId } = await params;
  const query = await searchParams;
  const candidate = typeof query.returnTo === "string" ? query.returnTo : "";
  const returnTo = candidate.startsWith("/") && !candidate.startsWith("//") && !candidate.includes("\\") && !/[\r\n]/.test(candidate) ? candidate : "/dashboard";
  const user = await requireUser("/dashboard/sites/" + encodeURIComponent(siteId) + "/edit");
  const draft = await getSiteDraftForUser(user.id, siteId);
  if (!draft) notFound();
  const deletion = await getSiteDeletionRequestForUser(user.id, siteId);
  const recoveryMethod = getAccountRecoveryMethod(user);

  return (
    <>
    <SiteDeletionStatusSync />
    <main className="studio-unified-editor-shell">
      
      {deletion ? <SiteDeletionRecovery siteId={draft.id} ownerId={user.id} ownerEmail={user.email ?? ""} requestedAt={deletion.requestedAt} graceUntil={deletion.graceUntil} recoveryMethod={recoveryMethod} serverNow={new Date().toISOString()} /> : null}
      <OriginalEditorWorkspace
        deletionPending={Boolean(deletion)}
        starterName={draft.revision === 0 && draft.slug.startsWith("classlink-") ? draft.name : undefined}
        templateId={draft.templateId}
        initialDocument={draft.document}
        siteId={draft.id}
        initialRevision={draft.revision}
        returnTo={returnTo}
        headerExtras={<SitePublicId publicId={draft.publicId} compact />}
      />
    </main>
    </>
  );
}
