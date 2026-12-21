import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import TemplatePreviewFrame from "@/features/templates/template-preview-frame";
import CreateSiteForm from "@/features/templates/create-site-form";
import { getCustomerTemplate } from "@/server/templates/customer-catalogue";
import { WorkspaceNavigation } from "@/features/sites/workspace-navigation";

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
  searchParams,
}: {
  params: Promise<{ templateSlug: string }>;
  searchParams: Promise<{ draftName?: string; draftTemplate?: string; returnTo?: string }>;
}) {
  const { templateSlug } = await params;
  const query = await searchParams;
  const template = getCustomerTemplate(templateSlug);
  if (!template) notFound();
  const candidateReturnTo = typeof query.returnTo === "string" ? query.returnTo : "";
  const returnTo = candidateReturnTo.startsWith("/templates") && !candidateReturnTo.startsWith("//") && !candidateReturnTo.includes("\\") && !/[\r\n]/.test(candidateReturnTo) ? candidateReturnTo : "/templates";

  return (
    <div className="workspace-shell workspace-shell-light customer-workspace-shell">
      <WorkspaceNavigation active="templates" />
      <div className="workspace-main">
        <header className="workspace-topbar workspace-topbar-light"><span>Workspace <span aria-hidden="true">/</span> Template Gallery <span aria-hidden="true">/</span> Preview</span></header>
        <main className="customer-template-detail-shell">
      <Link className="template-preview-back" href={returnTo}>← All templates</Link>
      <header className="customer-template-detail-heading">
        <p className="template-dev-meta">{template.manifest.category} · version {template.manifest.version}</p>
        <h1>{template.manifest.name}</h1>
        <p>{template.manifest.description}</p>
        <div className="customer-template-use-cases">
          {template.manifest.useCases.map((item) => <span key={item}>{item}</span>)}
        </div>
      </header>
      <TemplatePreviewFrame templateId={template.manifest.id} document={template.defaultDocument} />
      <section className="customer-template-create" aria-labelledby="create-site-title">
        <h2 id="create-site-title">Make this template yours</h2>
        <p>Start with a private draft, then customise your content in the editor.</p>
        <CreateSiteForm templateId={template.manifest.id} templateName={template.manifest.name} nextPath={"/templates/" + encodeURIComponent(templateSlug)} initialName={query.draftTemplate === template.manifest.id && typeof query.draftName === "string" ? query.draftName.slice(0, 80) : undefined} />
      </section>
      <p className="customer-catalogue-note">This is a read-only preview of the published template. Your website and its versioned content snapshot are created only after you choose this template in the creation flow.</p>
        </main>
      </div>
    </div>
  );
}
