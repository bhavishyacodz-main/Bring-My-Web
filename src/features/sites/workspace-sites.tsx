"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import type { SiteSummary } from "@/features/sites/site-types";
import { SiteDeletionRecovery } from "./site-deletion-recovery";
import { SitePublicId } from "./site-public-id";
import { SitePublicLink } from "./site-public-link";
import { SiteDeletionStatusSync } from "./site-deletion-status-sync";
import { WorkspaceNavigation } from "./workspace-navigation";

type Filter = "all" | "published" | "draft" | "expired" | "unconfirmed";
type Sort = "updated" | "name" | "status";
type View = "grid" | "list";

const templateArt = (templateId: string) => ({
  biostudio: "biostudio",
  tpl_biostudio_v1: "biostudio",
  skillbridge: "skillbridge",
  tpl_skillbridge_education_v1: "skillbridge",
  tpl_rentanything_auto_v1: "rentanything",
} as Record<string, string>)[templateId] ?? "default";
const templateMark = (templateId: string) => templateId === "tpl_skillbridge_education_v1" || templateId === "skillbridge" ? "S" : templateId === "tpl_rentanything_auto_v1" ? "R" : "B";
const statusLabel = (status: string) => {
  if (status === "published" || status === "live") return "Published";
  if (status === "payment_pending") return "Payment pending";
  if (status === "expired") return "Expired";
  return "Draft";
};
const statusPriority = (status: string) => status === "payment_pending" ? 0 : status === "expired" ? 1 : status === "draft" ? 2 : 3;
const dateLabel = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date unavailable" : new Intl.DateTimeFormat("en-IN", { month: "short", day: "numeric", year: "numeric", timeZone: "Asia/Kolkata" }).format(date);
};
const templateLabel = (templateId: string) => ({
  biostudio: "BioStudio", tpl_biostudio_v1: "BioStudio",
  skillbridge: "My SkillBridge", tpl_skillbridge_education_v1: "My SkillBridge",
  tpl_rentanything_auto_v1: "RentAnything",
} as Record<string, string>)[templateId] ?? "Website";

export function WorkspaceSites({ sites, ownerId, ownerEmail, isPlatformOwner = false }: { sites: SiteSummary[]; ownerId: string; ownerEmail: string; isPlatformOwner?: boolean }) {
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<Sort>("updated");
  const [view, setView] = useState<View>("grid");
  const publishedCount = sites.filter((site) => site.status === "published" || site.status === "live").length;
  const expiredCount = sites.filter((site) => site.status === "expired").length;
  const unconfirmedCount = sites.length - publishedCount - expiredCount;
  const visibleSites = useMemo(() => sites.filter((site) => {
    const published = site.status === "published" || site.status === "live";
    if (filter === "published" && !published) return false;
    if (filter === "draft" && (published || site.status === "expired" || site.status === "payment_pending")) return false;
    if (filter === "expired" && site.status !== "expired") return false;
    if (filter === "unconfirmed" && (published || site.status === "expired")) return false;
    const query = search.trim().toLocaleLowerCase();
    return !query || site.name.toLocaleLowerCase().includes(query) || site.slug.toLocaleLowerCase().includes(query) || templateLabel(site.templateId).toLocaleLowerCase().includes(query);
  }).sort((a, b) => {
    if (sort === "name") return a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
    if (sort === "status") return (statusPriority(a.status) - statusPriority(b.status)) || a.id.localeCompare(b.id);
    return ((Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0)) || a.id.localeCompare(b.id);
  }), [sites, filter, search, sort]);

  const reset = () => { setFilter("all"); setSearch(""); setSort("updated"); };

  return (
    <>
    <SiteDeletionStatusSync />
    <main className="workspace-shell workspace-shell-light">
      <WorkspaceNavigation active="sites" />

      <section className="workspace-main">
        <header className="workspace-topbar workspace-topbar-light">
          <span>Workspace <span aria-hidden="true">/</span> My sites</span>
          <span className="workspace-secure"><i /> PRIVATE WORKSPACE</span>
        </header>
        <div className="workspace-content workspace-content-light">
          <div className="sites-page-heading">
            <div><p className="sites-eyebrow">YOUR WORKSPACE</p><h1>My Sites</h1>
              <p className="sites-subtitle"><strong>{sites.length} {sites.length === 1 ? "website" : "websites"}</strong><span aria-hidden="true">•</span> Manage your website projects</p>
            </div>
            <div className="sites-heading-actions">
              <button className="sites-secondary-button" type="button" onClick={() => router.refresh()}>Refresh</button>
              <Link className="sites-primary-button" href="/templates"><span aria-hidden="true">＋</span> Create website</Link>
              {isPlatformOwner ? <Link className="sites-secondary-button" href="/dashboard/owner">Owner Console</Link> : null}
            </div>
          </div>

          <div className="sites-toolbar">
            <label className="sites-search"><span className="sr-only">Search websites by name, slug or template</span><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m16 16 4 4"/></svg><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search websites by name, slug or template…" /></label>
            <div className="sites-toolbar-controls">
              <label className="sites-sort"><span className="sr-only">Sort websites</span><select value={sort} onChange={(event) => setSort(event.target.value as Sort)}><option value="updated">Recently updated</option><option value="name">Name (A–Z)</option><option value="status">Needs action first</option></select></label>
              <div className="sites-view-toggle" role="group" aria-label="Website layout">
                <button type="button" className={view === "grid" ? "active" : ""} aria-label="Grid view" aria-pressed={view === "grid"} onClick={() => setView("grid")}><span aria-hidden="true">▦</span></button>
                <button type="button" className={view === "list" ? "active" : ""} aria-label="List view" aria-pressed={view === "list"} onClick={() => setView("list")}><span aria-hidden="true">☷</span></button>
              </div>
            </div>
          </div>

          <div className="sites-filter-row" role="group" aria-label="Filter websites">
            <button type="button" aria-pressed={filter === "all"} className={filter === "all" ? "active" : ""} onClick={() => setFilter("all")}>All <span>{sites.length}</span></button>
            <button type="button" aria-pressed={filter === "published"} className={filter === "published" ? "active" : ""} onClick={() => setFilter("published")}>Published <span>{publishedCount}</span></button>
            <button type="button" aria-pressed={filter === "draft"} className={filter === "draft" ? "active" : ""} onClick={() => setFilter("draft")}>Draft <span>{sites.filter((site) => site.status === "draft").length}</span></button>
            <button type="button" aria-pressed={filter === "expired"} className={filter === "expired" ? "active" : ""} onClick={() => setFilter("expired")}>Expired <span>{expiredCount}</span></button>
            <button type="button" aria-pressed={filter === "unconfirmed"} className={filter === "unconfirmed" ? "active" : ""} onClick={() => setFilter("unconfirmed")}>Not confirmed live <span>{unconfirmedCount}</span></button>
          </div>

          {visibleSites.length ? <ul className={`workspace-site-cards workspace-site-cards--${view}`}>
            {visibleSites.map((site) => {
              const published = site.status === "published" || site.status === "live";
              const daysRemaining = typeof site.publishingDaysRemaining === "number"
                ? site.publishingDaysRemaining
                : null;
              const expiryDate = site.publishingExpiresAt && Number.isFinite(Date.parse(site.publishingExpiresAt))
                ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" }).format(new Date(site.publishingExpiresAt))
                : null;
              return <li className="workspace-site-card" key={site.id}>
                <div className={`workspace-site-art workspace-site-art--${templateArt(site.templateId)}`} aria-hidden="true"><span className="workspace-site-art-mark">{templateMark(site.templateId)}</span><span className="workspace-site-art-lines"><i/><i/><i/></span><span className="workspace-site-art-orb"/></div>
                <div className="workspace-site-card-copy">
                  <div className="workspace-site-title-row"><h2>{site.name}</h2><span className={`workspace-site-status workspace-site-status--${site.deletion ? "pending" : published ? "published" : site.status === "payment_pending" ? "pending" : site.status === "expired" ? "expired" : "draft"}`}>{site.deletion ? "Deletion pending" : statusLabel(site.status)}</span></div>
                  <p className="workspace-site-slug">/{site.slug}</p>
                  <SitePublicId publicId={site.publicId} compact />
                  <p className="workspace-site-updated">Updated {dateLabel(site.updatedAt)}</p>
                  {site.status === "expired" && !site.deletion ? <p className="workspace-site-expiry-note">Publishing access has expired. Your saved website remains in your account; renew publishing to make it public again.</p> : null}
                  {published && expiryDate && daysRemaining !== null ? <p className="workspace-site-expiry-note">Publishing access ends {expiryDate} · {daysRemaining} {daysRemaining === 1 ? "day" : "days"} remaining.</p> : null}
                  {site.deletion ? <SiteDeletionRecovery compact siteId={site.id} ownerId={ownerId} ownerEmail={ownerEmail} requestedAt={site.deletion.requestedAt} graceUntil={site.deletion.graceUntil} /> : <div className="workspace-site-actions"><Link className={site.status === "expired" ? "sites-secondary-button sites-secondary-button--small" : "sites-primary-button sites-primary-button--small"} href={`/dashboard/sites/${site.id}/edit`}>Edit website <span aria-hidden="true">→</span></Link>{site.status === "expired" ? <Link className="sites-primary-button sites-primary-button--small" href={`/dashboard/billing?site=${encodeURIComponent(site.id)}`}>Renew publishing <span aria-hidden="true">→</span></Link> : null}{published ? <SitePublicLink siteId={site.id} /> : null}</div>}
                </div>
              </li>;
            })}
          </ul> : <section className="sites-empty-filter"><span aria-hidden="true">⌕</span><h2>{sites.length ? "No websites match your filters" : "Your first website starts here"}</h2><p>{sites.length ? "Try another search or switch to a different status filter." : "Choose a template, add your content, and publish when you are ready."}</p>{sites.length ? <button type="button" onClick={reset} className="sites-secondary-button">Reset filters</button> : <Link href="/templates" className="sites-primary-button">Browse templates</Link>}</section>}
        </div>
      </section>
    </main>
    </>
  );
}
