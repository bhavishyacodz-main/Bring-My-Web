import Link from "next/link";
import { ArrowUpRight, ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { topics, type Topic } from "@/features/designs/categories";
import { TemplateShare } from "./template-share";

type Props = {
  name: string;
  topic: Topic;
  href: string;
  sharePath: string;
  price?: number;
  duration?: string;
  cover: ReactNode;
  traits: string[];
  resume?: boolean;
  children: ReactNode;
};

export function GalleryCard({ name, topic, href, sharePath, price, duration, cover, traits, resume, children }: Props) {
  return (
    <li className="market-card" data-topic={topic}>
      <div className="market-cover">
        {cover}
        <span className="market-open" aria-hidden="true">Preview <ArrowUpRight size={17} /></span>
      </div>
      <div className="market-title">
        <Link href={href} aria-label={"Preview " + name} prefetch={false}><h2>{name}</h2></Link>
        <TemplateShare name={name} path={sharePath} />
      </div>
      <p className="market-traits">{[topics[topic][1], ...traits.filter(Boolean).slice(0, 2)].join(" · ")}</p>
      <div className="market-price">{price === undefined ? "Pricing unavailable" :
        <><strong>From ₹{price.toLocaleString("en-IN")}</strong> {duration && <span> / {duration}</span>}</>}
      </div>
      <details className="market-options" open={resume || undefined}>
        <summary aria-label={"Quick edit " + name}>Quick edit <ChevronDown size={15} aria-hidden="true" /></summary>
        <div className="market-actions">{children}</div>
      </details>
    </li>
  );
}
