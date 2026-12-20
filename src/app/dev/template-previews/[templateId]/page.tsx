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
  searchParams,
}: {
  params: Promise<{ templateId: string }>;
  searchParams: Promise<{ fixture?: string }>;
}) {
  if (process.env.NODE_ENV !== "development") notFound();

  const { templateId } = await params;
  const { fixture } = await searchParams;
  const template = getTemplatePackage(templateId);
  if (!template) notFound();

  // Isolated regression fixture: never changes the registered/published package.
  let previewTemplate = template;
  let previewDocument = template.defaultDocument;
  if (fixture === "numeric-collection") {
    previewTemplate = structuredClone(template);
    const header = previewTemplate.schema.sections.find((section) => section.type === "header");
    const navItems = header?.propsSchema.properties?.navItems;
    if (!navItems?.items?.properties) notFound();
    navItems.items.properties.priority = {
      type: "integer",
      minimum: 1,
      maximum: 5,
      default: 1,
    };
    navItems.items.properties.rating = {
      type: "number",
      minimum: 0.3,
      maximum: 0.4,
      multipleOf: 0.2,
    };
  } else if (fixture === "media-clear") {
    previewDocument = structuredClone(template.defaultDocument);
    const hero = previewDocument.sections.find((section) => section.type === "hero");
    if (!hero) notFound();
    hero.props.heroImageAssetId = "fixture-selected-image";
    hero.props.heroImageAlt = "Keep this alt text";
  }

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
        templateId={previewTemplate.manifest.id}
        initialDocument={previewDocument}
        templatePackage={previewTemplate}
      />
      <p className="template-dev-warning">
        This development editor edits an in-memory copy only. No website draft, database row, upload or publication is created.
      </p>
    </main>
  );
}
