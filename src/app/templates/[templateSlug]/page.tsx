import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import TemplatePreviewFrame from "@/features/templates/template-preview-frame";
import { getCustomerTemplate } from "@/server/templates/customer-catalogue";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ templateSlug: string }> }): Promise<Metadata> {
  const { templateSlug } = await params;
  const template = getCustomerTemplate(templateSlug);
  if (!template) return { title: "Template not found", robots: { index: false, follow: false } };
  return {
    title: template.manifest.name,
    description: template.manifest.description,
  };
}

export default async function CustomerTemplatePreviewPage({
  params,
}: {
  params: Promise<{ templateSlug: string }>;
}) {
  const { templateSlug } = await params;
  const template = getCustomerTemplate(templateSlug);
  if (!template) notFound();

  return (
    <main className="customer-template-detail-shell">
      <Link className="template-preview-back" href="/templates">← All templates</Link>
      <header className="customer-template-detail-heading">
        <p className="template-dev-meta">{template.manifest.category} · version {template.manifest.version}</p>
        <h1>{template.manifest.name}</h1>
        <p>{template.manifest.description}</p>
        <div className="customer-template-use-cases">
          {template.manifest.useCases.map((item) => <span key={item}>{item}</span>)}
        </div>
      </header>
      <TemplatePreviewFrame templateId={template.manifest.id} document={template.defaultDocument} />
      <p className="customer-catalogue-note">This is a read-only preview of the published template. Your website and its versioned content snapshot are created only after you choose this template in the creation flow.</p>
    </main>
  );
}
