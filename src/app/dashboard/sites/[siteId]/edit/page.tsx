import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import OriginalEditorWorkspace from "@/features/templates/original-editor-workspace";
import "@/site-studio/editor/easy-editing.css";
import "@/site-studio/editor/guided-editing-renovation.css";
import "@/site-studio/packages/bio-studio/biostudio-brand-proposal.css";
import "@/site-studio/editor/onboarding-renovation.css";
import "@/site-studio/editor/quiet-confidence-editor.css";
import "@/site-studio/editor/quiet-confidence-composition.css";
import "@/site-studio/editor/editor-content-review.css";
import "@/site-studio/editor/media-preview-renovation.css";
import "@/site-studio/packages/skillbridge-education/skillbridge-studio-renovation.css";
import "@/site-studio/editor/stack-mode-carousel-manager.css";
import "@/site-studio/packages/bio-studio/bio-ps5.css";
import "@/site-studio/editor/stack-mode-direct.css";
import "@/site-studio/editor/quiet-confidence-tools.css";
import "@/site-studio/forms/universal-form-library.css";
import "@/site-studio/forms/universal-form.css";
import "@/site-studio/packages/bio-studio/bio-visual-editor.css";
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
      <OriginalEditorWorkspace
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
