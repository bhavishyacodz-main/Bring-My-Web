"use client";
import { designFor } from "@/features/templates/instant/model";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { BookIllustration } from "@/features/templates/classlink/book";
import { LayoutGrid, List as ListIcon, Pencil, PanelsTopLeft, Plus, RefreshCw, Inbox, Eye } from "lucide-react";
import type { AccountRecoveryMethod, SiteSummary } from "@/features/sites/site-types";
import { matchesPublishedSite } from "./public-availability";
import { formatRemainingTime } from "./access-duration";
import {
  compareWorkspaceSites,
  countWorkspaceSiteCategories,
  getWorkspaceSiteCategory,
  getWorkspaceSiteStatusLabel,
  getWorkspaceSiteStatusTone,
  matchesWorkspaceSiteFilter,
  matchesWorkspaceSiteSearch,
  type WorkspaceSiteFilter,
  type WorkspaceSiteSort,
} from "./workspace-site-utils";
import { SiteDeletionRecovery } from "./site-deletion-recovery";
import { SiteDeletionRequest } from "./site-deletion-request";
import { SitePublicId } from "./site-public-id";
import { SiteLinkEditor } from "./site-link-editor";
import { SitePublicLink } from "./site-public-link";
import { SiteDeletionStatusSync } from "./site-deletion-status-sync";
import { SiteTrialCountdown } from "./site-trial-countdown";
import { WorkspaceNavigation } from "./workspace-navigation";
import { getTemplatePackage, templateSupportsEnquiries } from "@/features/templates/template-registry";
import { SiteRename } from "./site-rename";
import "./workspace-sites.css";

type View = "grid" | "list";

const templateArt = (templateId: string) => {
  const manifest = getTemplatePackage(templateId)?.manifest;
  if (!manifest) return "default";
  if (manifest.tags.includes("gym")) return "gym";
  if (manifest.tags.includes("cars")) return "rentanything";
  return manifest.category === "education" ? "skillbridge" : "biostudio";
};
const templateMark = (templateId: string) => {
  const manifest = getTemplatePackage(templateId)?.manifest;
  if (!manifest) return "🌐";
  if (manifest.tags.includes("gym")) return "🏋️";
  if (manifest.tags.includes("cars")) return "🚗";
  if (manifest.category === "education") return "📚";
  return manifest.category === "business" ? "🎨" : "🌐";
};
function SiteCoverPreview({ siteId, publicSlug, templateId, siteName, published, classLink, updatedAt, deleting }: {
  siteId: string;
  publicSlug?: string;
  templateId: string;
  siteName: string;
  published: boolean;
  classLink: boolean;
  updatedAt: string;
  deleting: boolean;
}) {
  const design = designFor(templateId);
  const previewPath = published
    ? "/s/" + encodeURIComponent(publicSlug ?? siteId)
    : "/dashboard/sites/" + encodeURIComponent(siteId) + "/preview?cover=1&revision=" + encodeURIComponent(updatedAt);
  const [readyPath, setReadyPath] = useState("");
  const previewReady = !deleting && readyPath === previewPath;
  const inspectPreview = useCallback((frame: HTMLIFrameElement | null) => {
    if (!frame) return;
    const page = frame.contentDocument;
    const matches = published
      ? matchesPublishedSite(page, siteId)
      : page?.querySelector<HTMLElement>(".workspace-draft-cover-canvas")?.dataset.siteId === siteId;
    setReadyPath(matches ? previewPath : "");
  }, [published, siteId, previewPath]);

  return (
    <div className={`workspace-site-cover workspace-site-cover--${templateArt(templateId)}`} aria-label={siteName + " website cover"}>
      {design ? <div className="workspace-instant-cover" data-design={design.slug} aria-hidden="true">
        <div className="workspace-instant-cover-copy"><small>{design.name}</small><div>{siteName}</div><small>{design.intent}</small></div>
        <div className="workspace-instant-cover-art"><PanelsTopLeft size={38} strokeWidth={1.3} /></div>
      </div> : classLink ? <div className="wm-academy" aria-hidden="true"><BookIllustration /></div> : <div className={`workspace-site-art workspace-site-art--${templateArt(templateId)}`} aria-hidden="true">
        <span className="workspace-site-art-mark">{templateMark(templateId)}</span>
        <span className="workspace-site-art-lines"><i/><i/><i/></span>
        <span className="workspace-site-art-orb"/>
      </div>}
      {!deleting ? (
        <iframe
          className="workspace-site-cover-frame"
          key={previewPath}
          src={previewPath}
          style={{ opacity: previewReady ? 1 : 0 }}
          ref={inspectPreview}
          onLoad={event => inspectPreview(event.currentTarget)}
          title={siteName + (published ? " published website preview" : " private draft cover")}
          loading="lazy"
          tabIndex={-1}
          aria-hidden="true"
          referrerPolicy="strict-origin-when-cross-origin"
          onError={() => setReadyPath("")}
        />
      ) : null}
      <span className="workspace-site-cover-label">{previewReady ? published ? "Website preview" : "Draft preview" : "Template cover"}</span>
    </div>
  );
}

const dateLabel = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  const parts = new Intl.DateTimeFormat("en-IN", {
    day: "2-digit", month: "short", year: "numeric",
    hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata",
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? "";
  return part("day") + " " + part("month") + " " + part("year") + ", " +
    part("hour") + ":" + part("minute") + " " + part("dayPeriod").toLowerCase() + " IST";
};

const relativeDateLabel = (value: string, serverNow?: string) => {
  const updated = Date.parse(value);
  const now = serverNow ? Date.parse(serverNow) : Number.NaN;
  if (!Number.isFinite(updated) || !Number.isFinite(now)) return dateLabel(value);
  const elapsed = Math.max(0, now - updated);
  if (elapsed < 60_000) return "just now";
  if (elapsed < 3_600_000) return Math.floor(elapsed / 60_000) + " min ago";
  if (elapsed < 86_400_000) return Math.floor(elapsed / 3_600_000) + " hr ago";
  return Math.floor(elapsed / 86_400_000) + " days ago";
};


const FILTER_LABELS: Record<WorkspaceSiteFilter, string> = {
  all: "all websites",
  published: "published",
  draft: "draft",
  expired: "expired",
  unconfirmed: "needs attention",
};

export function WorkspaceSites({ sites, ownerId, ownerEmail, publicOrigin = "", recoveryMethod = "unsupported", isPlatformOwner = false }: { sites: SiteSummary[]; ownerId: string; ownerEmail: string; publicOrigin?: string; recoveryMethod?: AccountRecoveryMethod; isPlatformOwner?: boolean }) {
  const router = useRouter();
  const [filter, setFilter] = useState<WorkspaceSiteFilter>("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<WorkspaceSiteSort>("updated");
  const [view, setView] = useState<View>("grid");
  const [preferencesReady, setPreferencesReady] = useState(false);
  const [isRefreshing, startRefresh] = useTransition();
  const [hasRefreshed, setHasRefreshed] = useState(false);

  /* eslint-disable react-hooks/set-state-in-effect -- Browser preferences are read after mount so the server-rendered defaults stay hydration-safe. */
  useEffect(() => {
    try {
      const viewKey = "bringmyweb:sites:view:" + ownerId;
      const savedView = window.localStorage.getItem(viewKey);
      if (savedView === "grid" || savedView === "list") setView(savedView);
      const savedState = window.sessionStorage.getItem("bringmyweb:sites:state:" + ownerId);
      if (savedState) {
        const parsed = JSON.parse(savedState) as { filter?: unknown; search?: unknown; sort?: unknown };
        if (parsed.filter === "all" || parsed.filter === "published" || parsed.filter === "draft" || parsed.filter === "expired" || parsed.filter === "unconfirmed") setFilter(parsed.filter);
        if (typeof parsed.search === "string") setSearch(parsed.search.slice(0, 120));
        if (parsed.sort === "updated" || parsed.sort === "name" || parsed.sort === "status") setSort(parsed.sort);
      }
    } catch {
      // Preferences are optional; an unavailable browser store must not block the dashboard.
    } finally {
      setPreferencesReady(true);
    }
  }, [ownerId]);
  /* eslint-enable react-hooks/set-state-in-effect */

  useEffect(() => {
    if (!preferencesReady) return;
    try {
      window.localStorage.setItem("bringmyweb:sites:view:" + ownerId, view);
      window.sessionStorage.setItem("bringmyweb:sites:state:" + ownerId, JSON.stringify({ filter, search, sort }));
    } catch {
      // Continue normally when storage is disabled or full.
    }
  }, [filter, ownerId, preferencesReady, search, sort, view]);
  const refreshMessage = isRefreshing ? "" : hasRefreshed ? "Refresh finished" : "";

  const counts = useMemo(() => countWorkspaceSiteCategories(sites), [sites]);
  const publishedCount = counts.published;
  const draftCount = counts.draft;
  const expiredCount = counts.expired;
  const unconfirmedCount = counts.pending + counts.unknown;
  const visibleSites = useMemo(() => sites
    .filter((site) => matchesWorkspaceSiteFilter(site, filter))
    .filter((site) => matchesWorkspaceSiteSearch(site, search))
    .sort((a, b) => compareWorkspaceSites(a, b, sort)),
  [sites, filter, search, sort]);

  const reset = () => { setFilter("all"); setSearch(""); };
  const normalizedSearch = search.trim();

  return (
    <>
    <SiteDeletionStatusSync />
    <main className="workspace-shell workspace-shell-light">
      <WorkspaceNavigation active="sites" accountLabel={ownerEmail || "Your account"} />

      <section className="workspace-main">
        <div className="workspace-content workspace-content-light wm-library">
          <div className="sites-page-heading">
            <div><h1>My Sites</h1><p className="sites-subtitle">{sites.length ? "Your websites, publishing access and enquiries — all in one place." : "Choose a template and create your first website."}</p></div>
            <div className="sites-heading-actions">
              {sites.length > 0 && <button className="sites-secondary-button wm-refresh" title="Refresh websites" type="button" onClick={() => { setHasRefreshed(true); startRefresh(() => router.refresh()); }} disabled={isRefreshing} aria-label="Refresh websites">
                <RefreshCw aria-hidden size={17} className={isRefreshing ? "wm-turn" : ""}/><span className="sr-only">{isRefreshing ? "Refreshing…" : "Refresh"}</span>
              </button>}
              <span className="sites-refresh-feedback sr-only" role="status" aria-live="polite">{refreshMessage}</span>
              <Link className="sites-primary-button" href="/templates"><Plus size={17} aria-hidden/> New website</Link>
              {isPlatformOwner ? <Link className="sites-secondary-button" href="/dashboard/owner" prefetch={false}>Owner dashboard</Link> : null}
            </div>
          </div>

          {sites.length > 1 || normalizedSearch || filter !== "all" ? <>
          <div className="sites-toolbar">
            <div className="sites-search"><label><span className="sr-only">Search your websites</span><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m16 16 4 4"/></svg><input value={search} maxLength={120} onChange={(event) => setSearch(event.target.value.slice(0, 120))} placeholder="Search website name, template or public link" /></label>{search ? <button type="button" className="sites-search-clear" onClick={() => setSearch("")} aria-label="Clear search">Clear</button> : null}</div>
            <div className="sites-toolbar-controls">
              <label className="sites-sort"><span className="sr-only">Sort websites</span><select value={sort} onChange={(event) => setSort(event.target.value as WorkspaceSiteSort)}><option value="updated">Recently updated</option><option value="name">Name (A–Z)</option><option value="status">Needs attention first (pending, unknown, expired)</option></select></label>
              <div className="sites-view-toggle" role="group" aria-label="Website layout">
                <button type="button" className={view === "grid" ? "active" : ""} aria-label="Grid view" aria-pressed={view === "grid"} onClick={() => setView("grid")}><LayoutGrid size={16} aria-hidden="true" /></button>
                <button type="button" className={view === "list" ? "active" : ""} aria-label="List view" aria-pressed={view === "list"} onClick={() => setView("list")}><ListIcon size={16} aria-hidden="true" /></button>
              </div>
            </div>
          </div>

          <div className="sites-filter-row" role="group" aria-label="Filter websites">
            <button type="button" aria-pressed={filter === "all"} className={filter === "all" ? "active" : ""} onClick={() => setFilter("all")}>All <span>{sites.length}</span></button>
            <button type="button" aria-pressed={filter === "published"} className={filter === "published" ? "active" : ""} onClick={() => setFilter("published")}>Published <span>{publishedCount}</span></button>
            <button type="button" aria-pressed={filter === "draft"} className={filter === "draft" ? "active" : ""} onClick={() => setFilter("draft")}>Draft <span>{draftCount}</span></button>
            <button type="button" aria-pressed={filter === "expired"} className={filter === "expired" ? "active" : ""} onClick={() => setFilter("expired")}>Expired <span>{expiredCount}</span></button>
            <button type="button" aria-pressed={filter === "unconfirmed"} className={filter === "unconfirmed" ? "active" : ""} onClick={() => setFilter("unconfirmed")}>Needs attention <span>{unconfirmedCount}</span></button>
          </div>
          <p className="sites-filter-context" aria-live="polite">
            Showing {visibleSites.length} of {sites.length} websites.
          </p>

          </> : null}
          {visibleSites.length ? <ul className={`workspace-site-cards workspace-site-cards--${view}`}>
            {visibleSites.map((site) => {
              const published = site.status === "published" || site.status === "live";
              const expirySource = site.publishingExpiresAt ?? site.latestPurchasedPublishingExpiresAt;
              const expiryDate = expirySource && Number.isFinite(Date.parse(expirySource))
                ? dateLabel(expirySource)
                : null;
              const paidPlanRemainingPercent = (() => {
                if (site.trialStatusAvailable === false || site.publishingEntitlementSource !== "payment" || !site.currentPublishingStartsAt ||
                    !site.currentPublishingExpiresAt || !site.serverNow) return null;
                const start = Date.parse(site.currentPublishingStartsAt);
                const end = Date.parse(site.currentPublishingExpiresAt);
                const now = Date.parse(site.serverNow);
                if (!Number.isFinite(start) || !Number.isFinite(end) || !Number.isFinite(now) || end <= start) return null;
                return Math.round(Math.max(0, Math.min(100, ((end - now) / (end - start)) * 100)));
              })();
              const trialCountdownDates = site.trialUsed === true && typeof site.trialStartedAt === "string" && typeof site.trialExpiresAt === "string"
                ? { startedAt: site.trialStartedAt, expiresAt: site.trialExpiresAt }
                : null;
              const showTrialCountdown = Boolean(trialCountdownDates && (site.publishingEntitlementSource === "trial" || (site.status === "expired" && site.hasPaidEntitlement === false)));
              const trialStatusLabel = site.publishingEntitlementSource === "payment"
                ? "Paid plan active"
                : site.publishingEntitlementSource === "trial"
                  ? "Free trial active"
                  : site.publishingEntitlementSource?.startsWith("complimentary")
                    ? "Free publishing access"
                    : site.status === "expired" && site.hasPaidEntitlement
                      ? "Paid plan expired"
                      : site.trialStatusAvailable === false
                        ? site.trialUsed ? "Trial used · current status unavailable" : "Access status unavailable"
                        : site.trialUsed
                          ? "Free trial used"
                          : site.firstPublicationSource === "payment"
                            ? "Trial not used · paid first publication"
                            : site.firstPublicationSource
                              ? "Trial not used"
                              : site.status === "expired"
                                ? "Trial not activated"
                                : designFor(site.templateId)?.trial === false ? "Paid publishing only" : "Free trial available";
              const classLink = site.templateId === "tpl_skillbridge_education_v1" && site.slug.startsWith("classlink-");
              return <li className="workspace-site-card" key={site.id} id={"site-"+site.id}>
                <SiteCoverPreview classLink={classLink} key={String(site.publishedVersion) + String(published)} siteId={site.id} publicSlug={site.publicSlug} templateId={site.templateId} siteName={site.name} published={published} updatedAt={site.updatedAt} deleting={Boolean(site.deletion)} />
                <div className="workspace-site-card-copy">
                  <div className="wm-meta"><span>{classLink ? "ClassLink" : getTemplatePackage(site.templateId)?.manifest.name ?? "Website"}</span><span title={dateLabel(site.updatedAt)}>Updated {relativeDateLabel(site.updatedAt, site.serverNow)}</span></div>
                  <div className="workspace-site-title-row"><h2>{site.name}</h2><span className={`workspace-site-status workspace-site-status--${site.deletion || published ? "pending" : getWorkspaceSiteStatusTone(site.status)}`}>{site.deletion ? "Deletion requested" : published ? "Publication saved" : getWorkspaceSiteStatusLabel(site.status)}</span></div>
                  <div className="workspace-site-actions">
                    {site.deletion ? (
                      <SiteDeletionRecovery compact siteId={site.id} ownerId={ownerId} ownerEmail={ownerEmail} requestedAt={site.deletion.requestedAt} graceUntil={site.deletion.graceUntil} recoveryMethod={recoveryMethod} serverNow={site.trialStatusAvailable === false ? undefined : site.serverNow} />
                    ) : (
                      <>
                        {published ? <>
                          <a className="sites-primary-button sites-primary-button--small" href={`/s/${encodeURIComponent(site.publicSlug ?? site.id)}`} target="_blank" rel="noopener noreferrer" aria-label={"Visit " + site.name}><Eye size={15} aria-hidden/> Visit website</a>
                          <Link className="sites-secondary-button sites-secondary-button--small" href={`/dashboard/sites/${site.id}/edit`} aria-label={"Edit " + site.name}><Pencil size={15} aria-hidden/> Edit website</Link>
                        </> : site.status === "expired" ? <>
                          <Link className="sites-primary-button sites-primary-button--small" href={`/dashboard/billing?site=${encodeURIComponent(site.id)}&returnTo=%2Fdashboard`}>{site.templateId === "tpl_gym_membership_manager_v1" ? "Renew Gym Manager access" : "Renew publishing"} <span aria-hidden="true">→</span></Link>
                          <Link className="sites-secondary-button sites-secondary-button--small" href={`/dashboard/sites/${site.id}/edit`} aria-label={"Edit " + site.name}><Pencil size={15} aria-hidden/> Edit website</Link>
                        </> : <>
                          <Link className="sites-primary-button sites-primary-button--small" href={`/dashboard/sites/${site.id}/edit`} aria-label={"Edit " + site.name}><Pencil size={15} aria-hidden/> Edit website</Link>
                          <Link className="sites-secondary-button sites-secondary-button--small wm-preview" aria-label={"Preview draft for "+site.name} title="Preview draft" href={`/dashboard/sites/${site.id}/preview`}><Eye size={17} aria-hidden/></Link>
                        </>}
                        {site.templateId !== "tpl_gym_membership_manager_v1" && templateSupportsEnquiries(site.templateId) ? <Link className="sites-secondary-button sites-secondary-button--small" href={`/dashboard/enquiries?site=${encodeURIComponent(site.id)}`}><Inbox size={16} aria-hidden/> Open enquiries{typeof site.unreadEnquiryCount === "number" && site.unreadEnquiryCount > 0 ? " (" + site.unreadEnquiryCount + ")" : ""}</Link> : null}
                        {site.templateId === "tpl_gym_membership_manager_v1" ? <Link className="sites-secondary-button sites-secondary-button--small" href={`/dashboard/sites/${site.id}/gym`}>Open Gym Manager <span aria-hidden="true">→</span></Link> : null}
                        {site.templateId === "tpl_rentanything_auto_v1" ? <Link className="sites-secondary-button sites-secondary-button--small" href={`/dashboard/sites/${site.id}/fleet`}>Open Fleet Studio <span aria-hidden="true">→</span></Link> : null}
                        {site.status === "payment_pending" ? <Link className="sites-secondary-button sites-secondary-button--small" href={`/dashboard/billing?site=${encodeURIComponent(site.id)}&returnTo=%2Fdashboard`}>Check payment status <span aria-hidden="true">→</span></Link> : null}
                        {getWorkspaceSiteCategory(site.status) === "unknown" ? <button className="sites-secondary-button sites-secondary-button--small" type="button" onClick={() => router.refresh()}>Retry status check</button> : null}
                      </>
                    )}
                  </div>
                  {!site.deletion ? <>
                    <div className="workspace-site-management">
                      <SiteRename siteId={site.id} siteName={site.name} />
                      {published ? <SitePublicLink siteId={site.id} siteName={site.name} publicSlug={site.publicSlug} publicOrigin={publicOrigin} publishedVersion={site.publishedVersion} showVisitLink={false} /> : <SiteLinkEditor key={site.id} siteId={site.id} publicSlug={site.publicSlug} publicOrigin={publicOrigin} setup={!site.publishedVersion} initiallyOpen={false} />}
                    </div>
                    <details className="workspace-site-danger-zone">
                      <summary>Delete website</summary>
                      <SiteDeletionRequest siteId={site.id} siteName={site.name} ownerId={ownerId} ownerEmail={ownerEmail} recoveryMethod={recoveryMethod} />
                    </details>
                  </> : null}
                  <div className="wm-access">
                  {showTrialCountdown ? null : <p className="workspace-site-trial-status">Access: {trialStatusLabel}</p>}
                  {paidPlanRemainingPercent !== null ? <div className="workspace-site-plan-progress">
                    <div><strong>Paid publishing plan</strong><span>{paidPlanRemainingPercent}% remaining</span></div>
                    <progress max={100} value={paidPlanRemainingPercent} aria-label="Paid publishing plan time remaining" />
                  </div> : null}
                  {site.status === "expired" && !site.deletion && !site.upcomingPublishingPlans?.length ? <p className="workspace-site-expiry-note">{site.templateId === "tpl_gym_membership_manager_v1"
                    ? "Gym Manager access expired" + (expiryDate ? " on " + expiryDate : "") + ". Your gym records remain saved. Choose a plan to restore access."
                    : "Publishing access has expired. Your saved website remains in your account. Editing stays free." + (expiryDate ? " Access ended on " + expiryDate + "." : "")}</p> : null}
                  {published && site.continuousPublishingExpiresAt && site.publishingEntitlementSource !== "trial" ? <p className="workspace-site-expiry-note">Publishing access ends {dateLabel(site.continuousPublishingExpiresAt)} · {formatRemainingTime(site.continuousPublishingExpiresAt, site.serverNow)}.</p> : null}
                  {site.upcomingPublishingPlans?.length ? <div className="workspace-site-expiry-note">
                    <strong>{site.upcomingPublishingPlans.length} upcoming {site.upcomingPublishingPlans.length === 1 ? "plan" : "plans"} purchased</strong>
                    {site.upcomingPublishingPlans.map((plan, index) => <p key={plan.startsAt + "-" + index}>Starts {dateLabel(plan.startsAt)}{plan.durationDays ? " · " + plan.durationDays + " days" : ""}{plan.amountInr !== null ? " · " + new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(plan.amountInr) : ""}</p>)}
                  </div> : null}
                  {showTrialCountdown && trialCountdownDates ? <SiteTrialCountdown startedAt={trialCountdownDates.startedAt} expiresAt={trialCountdownDates.expiresAt} serverNow={site.serverNow} templateId={site.templateId} onExpire={() => router.refresh()} /> : null}

                  </div>
                  <div className="wm-details">
                    {published && <p className="workspace-site-slug">Website address: /s/{site.publicSlug ?? site.slug}</p>}
                    <SitePublicId publicId={site.publicId} compact />
                  </div>
                </div>
              </li>;
            })}
          </ul> : <section className="sites-empty-filter"><PanelsTopLeft size={34} aria-hidden/><h2>{sites.length ? "No websites match your filters" : "Your first website starts here"}</h2><p>{sites.length ? (normalizedSearch ? `No websites match “${normalizedSearch}” in the ${FILTER_LABELS[filter]} category.` : `There are no websites in the ${FILTER_LABELS[filter]} category.`) : "Start with a free draft. Explore templates, then publish when you are ready."}</p>{sites.length ? <button type="button" onClick={reset} className="sites-secondary-button">Clear filters</button> : <Link href="/templates" className="sites-primary-button">Explore templates</Link>}</section>}
        </div>
      </section>
    </main>
    </>
  );
}
