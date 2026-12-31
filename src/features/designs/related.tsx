import Link from "next/link";
import { launchTemplates } from "@/server/templates/customer-catalogue";
import { designs } from "@/server/templates/studio";
import { designFor } from "../templates/instant/model";
import TemplatePreviewFrame from "../templates/template-preview-frame";
import { groups, topicFor, topics, type Topic } from "./categories";
import { seed } from "./package";
export async function Related({ topic, path }: { topic: Topic; path: string }) {
  const group = topics[topic][0];
  const items = [
    ...(await designs().catch(() => [])).map(({ package: p, id }) => ({
      href: "/templates/design/" + id,
      topic: topicFor(p.base, p.topic, !!p.menu),
      id: designFor(p.base)!.id,
      name: p.name,
      doc: () => seed(p),
    })),
    ...launchTemplates().map(({ manifest: m, defaultDocument }) => ({
      href: "/templates/" + m.slug,
      topic: topicFor(m.slug),
      id: m.id,
      name: m.name,
      doc: () => defaultDocument,
    })),
  ]
    .filter((t) => t.href !== path && topics[t.topic][0] === group)
    .sort((a, b) => Number(b.topic === topic) - Number(a.topic === topic))
    .slice(0, 3);
  if (!items.length) return null;
  return (
    <aside className="bm-related">
      <div className="bm-results">
        <h2>Similar templates</h2>
        <Link href={"/templates?category=" + group}>
          All {groups[group].toLowerCase()} →
        </Link>
      </div>
      <div>
        {items.map((t) => (
          <Link key={t.href} href={t.href}>
            <div className="gallery-showcase">
              <div className="gallery-window">
                <TemplatePreviewFrame
                  compact
                  templateId={t.id}
                  document={t.doc()}
                />
              </div>
            </div>
            <strong>{t.name}</strong>
            <small>{topics[t.topic][1]}</small>
          </Link>
        ))}
      </div>
    </aside>
  );
}
