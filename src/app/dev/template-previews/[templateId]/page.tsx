import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import TemplateEditorWorkspace from "@/features/templates/editor-workspace";
import { getTemplatePackage } from "@/features/templates/template-registry";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Template preview",
  robots: { index: false, follow: false },
};

export default async function DevelopmentTemplatePreviewPage({
  params,
}: {
  params: Promise<{ templateId: string }>;
}) {
  if (process.env.NODE_ENV !== "development") notFound();

  const { templateId } = await params;
  const template = getTemplatePackage(templateId);
  if (!template) notFound();

  return (
    <main className="template-preview-shell">
      <header className="template-preview-toolbar">
        <div>
          <Link className="template-preview-back" href="/dev/template-previews">← All template previews</Link>
          <p className="template-dev-meta">Read-only internal preview · v{template.manifest.version}</p>
          <h1>{template.manifest.name}</h1>
          <p>{template.manifest.description}</p>
        </div>
        <span className="template-preview-status">{template.manifest.publicationStatus}</span>
      </header>
      <TemplateEditorWorkspace
        templateId={template.manifest.id}
        initialDocument={template.defaultDocument}
      />
      <p className="template-dev-warning">
        This development editor edits an in-memory copy only. No website draft, database row, upload or publication is created.
      </p>
    </main>
  );
}
