import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import TemplateEditorWorkspace from "@/features/templates/editor-workspace";
import { getSiteDraftForUser } from "@/server/sites/get-site-draft";
import { requireUser } from "@/server/auth/require-user";
import { getSiteDeletionRequestForUser } from "@/server/sites/site-deletion";
import { SiteDeletionRecovery } from "@/features/sites/site-deletion-recovery";
import { SiteDeletionStatusSync } from "@/features/sites/site-deletion-status-sync";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Edit website" };

export default async function EditWebsitePage({
  params,
}: {
  params: Promise<{ siteId: string }>;
}) {
  const user = await requireUser();
  const { siteId } = await params;
  const draft = await getSiteDraftForUser(user.id, siteId);
  if (!draft) notFound();
  const deletion = await getSiteDeletionRequestForUser(user.id, siteId);

  return (
    <>
    <SiteDeletionStatusSync />
    <main className="template-preview-shell">
      <header className="template-preview-toolbar">
        <div>
          <Link className="template-preview-back" href="/dashboard">← Workspace</Link>
          <p className="template-dev-meta">Draft revision {draft.revision} · template {draft.templateId}</p>
          <h1>{draft.name}</h1>
          <p>Save your draft, review publishing readiness, and manage immutable publication versions below.</p>
        </div>
        <span className="template-preview-status">Draft</span>
      </header>
      {deletion ? <SiteDeletionRecovery siteId={draft.id} ownerId={user.id} ownerEmail={user.email ?? ""} requestedAt={deletion.requestedAt} graceUntil={deletion.graceUntil} /> : null}
      <TemplateEditorWorkspace
        deletionPending={Boolean(deletion)}
        templateId={draft.templateId}
        initialDocument={draft.document}
        siteId={draft.id}
        initialRevision={draft.revision}
      />
    </main>
    </>
  );
}
