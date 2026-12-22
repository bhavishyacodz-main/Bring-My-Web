import Link from "next/link";
import { notFound } from "next/navigation";
import { listTemplatePackages } from "@/features/templates/template-registry";

export const dynamic = "force-dynamic";

export default function DevelopmentTemplatePreviewIndexPage() {
  if (process.env.NODE_ENV !== "development") notFound();

  const templates = listTemplatePackages();

  return (
    <main className="template-dev-shell">
      <header className="template-dev-heading">
        <p className="eyebrow">Development only · read-only</p>
        <h1>Templates</h1>
        <p>Inspect published templates and private experiments without publishing them or creating a site.</p>
      </header>
      <ul className="template-dev-list">
        {templates.map(({ manifest }) => (
          <li className="template-dev-card" key={manifest.id}>
            <div>
              <p className="template-dev-meta">{manifest.category} · v{manifest.version} · {manifest.publicationStatus}</p>
              <h2>{manifest.name}</h2>
              <p>{manifest.description}</p>
            </div>
            <Link className="primary-button" href={`/dev/template-previews/${manifest.slug}`}>
              Open preview
            </Link>
          </li>
        ))}
      </ul>
      <p className="template-dev-warning">
        These are internal previews. They are not customer-visible catalogue entries and cannot create websites.
      </p>
    </main>
  );
}
