import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteDraftPreviewRenderer } from "@/features/sites/site-draft-preview-renderer";
import { toEditorAssetReference } from "@/features/templates/original-editor-asset-refs";
import { collectSiteAssetIds } from "@/server/media/asset-references";
import { requireUser } from "@/server/auth/require-user";
import { getSiteDraftForUser } from "@/server/sites/get-site-draft";
import { getSiteDeletionRequestForUser } from "@/server/sites/site-deletion";
import "@/features/sites/workspace-sites.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Private draft preview",
  robots: { index: false, follow: false, noarchive: true },
};

export default async function SiteDraftPreviewPage({ params, searchParams }: { params: Promise<{ siteId: string }>; searchParams?: Promise<{ cover?: string }> }) {
  const { siteId } = await params;
  const user = await requireUser("/dashboard/sites/" + encodeURIComponent(siteId) + "/preview");
  const [draft, deletion] = await Promise.all([
    getSiteDraftForUser(user.id, siteId),
    getSiteDeletionRequestForUser(user.id, siteId),
  ]);
  if (!draft || deletion) notFound();

  const assetUrls = Object.fromEntries(
    collectSiteAssetIds(draft.document)
      .filter((assetId) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(assetId))
      .map((assetId): [string, string] => [
        toEditorAssetReference(assetId),
        "/api/sites/" + encodeURIComponent(siteId) + "/assets/" + encodeURIComponent(assetId) + "/image",
      ]),
  );

  if ((await searchParams)?.cover === "1") {
    return (
      <main className="workspace-draft-cover-canvas" data-site-id={draft.id}>
        <SiteDraftPreviewRenderer siteId={draft.id} templateId={draft.templateId} document={draft.document} assetUrls={assetUrls} />
      </main>
    );
  }

  return (
    <main className="workspace-draft-preview">
      <header className="workspace-draft-preview-bar">
        <div>
          <p className="workspace-draft-preview-eyebrow">Private draft preview</p>
          <h1>{draft.name}</h1>
          <p>Only you can view this unsaved-to-public draft preview. Your published website is unchanged.</p>
        </div>
        <div className="workspace-draft-preview-actions">
          <Link className="sites-secondary-button" href={"/dashboard/sites/" + encodeURIComponent(siteId) + "/edit"}>Back to editor</Link>
          <Link className="sites-primary-button" href="/dashboard">My Sites</Link>
        </div>
      </header>
      <section className="workspace-draft-preview-canvas" aria-label="Website draft preview">
        <SiteDraftPreviewRenderer
          siteId={draft.id}
          templateId={draft.templateId}
          document={draft.document}
          assetUrls={assetUrls}
        />
      </section>
    </main>
  );
}
