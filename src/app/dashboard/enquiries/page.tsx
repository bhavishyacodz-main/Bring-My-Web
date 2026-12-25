import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/server/auth/require-user";
import { createClient } from "@/lib/supabase/server";
import { WorkspaceNavigation } from "@/features/sites/workspace-navigation";
import { resolveEnquirySiteFilter } from "@/features/sites/enquiry-query";
import { EnquiryFilters } from "@/features/sites/enquiry-filters";
import { EnquiryActions, EnquiryContactActions } from "@/features/sites/enquiry-actions";
import { EnquiryMessage } from "@/features/sites/enquiry-message";
import { templateSupportsEnquiries } from "@/features/templates/template-registry";
import "./enquiries.css";

export const metadata: Metadata = { title: "Enquiries" };
export const dynamic = "force-dynamic";

type Enquiry = {
  id: string; site_id: string; name: string; email: string; phone: string; message_preview: string;
  created_at: string; consent_at: string | null;
  read_at: string | null; replied_at: string | null; archived_at: string | null;
};
type Status = "all" | "unread" | "replied" | "archived";
const PAGE_SIZE = 25;
const enquiryDateFormatter = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata",
});
function formatDate(value: string | null) {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date unavailable" : enquiryDateFormatter.format(date);
}
function countText(result: { count: number | null; error: unknown }) {
  return result.error || !Number.isSafeInteger(result.count) || (result.count as number) < 0
    ? "Unavailable" : String(result.count);
}
function escapePostgrestSearch(value: string) {
  // Preserve valid email/phone punctuation while escaping PostgREST grammar and LIKE wildcards.
  return value.replace(/\\/g, "\\\\").replace(/([,()%_])/g, "\\$1");
}

export default async function EnquiriesPage({ searchParams }: {
  searchParams: Promise<{ page?: string | string[]; site?: string | string[]; q?: string | string[]; sort?: string | string[]; status?: string | string[] }>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const requestedPage = Number(typeof params.page === "string" ? params.page : "1");
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0
    ? Math.min(requestedPage, Math.floor(Number.MAX_SAFE_INTEGER / PAGE_SIZE)) : 1;
  const query = (typeof params.q === "string" ? params.q : "").trim().slice(0, 100);
  const safeQuery = escapePostgrestSearch(query);
  const sort = params.sort === "oldest" ? "oldest" : "newest";
  const status: Status = params.status === "unread" || params.status === "replied" || params.status === "archived" ? params.status : "all";
  const supabase = await createClient();

  const [{ data: ownedSites, error: sitesError }, historicalEnquiries] = await Promise.all([
    supabase.from("sites").select("id, name, template_id").eq("user_id", user.id).order("name"),
    supabase.from("site_enquiries").select("site_id").eq("owner_id", user.id),
  ]);
  const sites = ownedSites ?? [];
  const siteNames = new Map(sites.map((site) => [site.id, site.name]));
  const historicalSiteIds = new Set((historicalEnquiries.data ?? []).map((row) => row.site_id));
  const enquirySites = sites.filter((site) =>
    templateSupportsEnquiries(site.template_id) || historicalSiteIds.has(site.id)
  );
  const filterableSites = historicalEnquiries.error ? sites : enquirySites;
  const { siteId: requestedSite, invalid: invalidSiteFilter } =
    resolveEnquirySiteFilter(params.site, filterableSites.map((site) => site.id));

  const countQuery = (kind: "active" | "unread" | "replied" | "archived") => {
    let result = supabase.from("site_enquiries")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", user.id);
    if (requestedSite) result = result.eq("site_id", requestedSite);
    if (kind === "unread") result = result.is("read_at", null).is("archived_at", null);
    else if (kind === "replied") result = result.not("replied_at", "is", null).is("archived_at", null);
    else if (kind === "archived") result = result.not("archived_at", "is", null);
    else result = result.is("archived_at", null);
    return result;
  };
  const [activeCount, unreadCount, repliedCount, archivedCount] = await Promise.all([
    countQuery("active"), countQuery("unread"), countQuery("replied"), countQuery("archived"),
  ]);

  const buildQuery = (withCount: boolean) => {
    let result = supabase.from("site_enquiries")
      .select("id, site_id, name, email, phone, message_preview, created_at, consent_at, read_at, replied_at, archived_at", withCount ? { count: "exact" } : undefined)
      .eq("owner_id", user.id)
      .order("created_at", { ascending: sort === "oldest" })
      .order("id", { ascending: true });
    if (requestedSite) result = result.eq("site_id", requestedSite);
    if (status === "unread") result = result.is("read_at", null).is("archived_at", null);
    else if (status === "replied") result = result.not("replied_at", "is", null).is("archived_at", null);
    else if (status === "archived") result = result.not("archived_at", "is", null);
    else result = result.is("archived_at", null);
    if (safeQuery) result = result.or(
      `name.ilike.%${safeQuery}%,email.ilike.%${safeQuery}%,phone.ilike.%${safeQuery}%,message.ilike.%${safeQuery}%`
    );
    return result;
  };

  let data: Enquiry[] | null = null;
  let error: unknown = null;
  let count: number | null = null;
  if (!invalidSiteFilter && !sitesError) {
    const result = await buildQuery(true).range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
    data = result.data as Enquiry[] | null;
    error = result.error;
    count = result.count;
  }
  const total = count ?? 0;
  const totalPages = count === null ? 1 : Math.max(1, Math.ceil(total / PAGE_SIZE));
  const displayPage = Math.min(page, totalPages);
  if (!error && !invalidSiteFilter && !sitesError && displayPage !== page) {
    const corrected = await buildQuery(true).range((displayPage - 1) * PAGE_SIZE, displayPage * PAGE_SIZE - 1);
    data = corrected.data as Enquiry[] | null;
    error = corrected.error;
    count = corrected.count;
  }
  const enquiries = (data ?? []) as Enquiry[];
  const base = new URLSearchParams();
  if (requestedSite) base.set("site", requestedSite);
  if (query) base.set("q", query);
  if (sort !== "newest") base.set("sort", sort);
  if (status !== "all") base.set("status", status);
  const pageHref = (nextPage: number) => {
    const next = new URLSearchParams(base);
    next.set("page", String(nextPage));
    return "/dashboard/enquiries?" + next.toString();
  };
  const tabHref = (nextStatus: Status) => {
    const next = new URLSearchParams(base);
    next.delete("page");
    if (nextStatus === "all") next.delete("status");
    else next.set("status", nextStatus);
    return "/dashboard/enquiries" + (next.size ? "?" + next.toString() : "");
  };
  const countFailed = [activeCount, unreadCount, repliedCount, archivedCount].some((item) => item.error || !Number.isSafeInteger(item.count));

  return (
    <main className="workspace-shell workspace-shell-light">
      <WorkspaceNavigation active="enquiries" accountLabel={user.email ?? "Your account"} />
      <section className="workspace-main">
        <header className="workspace-topbar workspace-topbar-light">
          <span>Workspace <span aria-hidden="true">/</span> Enquiries</span>
          <span className="workspace-secure"><i /> PRIVATE WORKSPACE</span>
        </header>
        <div className="workspace-content workspace-content-light bmw-enquiries-page">
          <div className="sites-page-heading">
            <div>
              <p className="sites-eyebrow">CUSTOMER MESSAGES</p>
              <h1>Enquiries</h1>
              <p className="sites-subtitle">Messages sent by visitors to your websites. Dates and times shown in India Standard Time (IST).</p>
            </div>
            <Link className="sites-secondary-button" href={pageHref(displayPage)}>Refresh enquiries</Link>
          </div>
          {sitesError ? <section className="bmw-enquiries-empty" role="alert">
            <h2>Website details could not be loaded</h2>
            <p>Your enquiry records have not been changed. Refresh the page to try again.</p>
          </section> : null}
          {historicalEnquiries.error ? <p className="form-message form-error" role="status">Some older website associations could not be checked. Website filtering is temporarily limited to your owned websites.</p> : null}
          {invalidSiteFilter ? <section className="form-message form-error" role="alert">
            <p>That website filter is unavailable. Choose one of your websites or reset filters.</p>
            <Link href="/dashboard/enquiries">Reset filters</Link>
          </section> : null}
          {countFailed ? <p className="form-message form-error" role="status">Some summary counts are temporarily unavailable. Retry to refresh them; unavailable counts are not shown as zero.</p> : null}

          <div className="bmw-enquiries-stats" aria-label="Enquiry summary">
            <article><span>Active enquiries</span><strong>{countText(activeCount)}</strong></article>
            <article><span>Unread <small>(within active)</small></span><strong>{countText(unreadCount)}</strong></article>
            <article><span>Replied <small>(within active)</small></span><strong>{countText(repliedCount)}</strong></article>
            <article><span>Archived</span><strong>{countText(archivedCount)}</strong></article>
          </div>

          <EnquiryFilters sites={filterableSites} query={query} site={requestedSite} sort={sort} />

          <nav className="bmw-enquiries-tabs" aria-label="Filter enquiries">
            {(["all", "unread", "replied", "archived"] as Status[]).map((value) => (
              <Link key={value} href={tabHref(value)} aria-current={status === value ? "page" : undefined}>
                {value === "all" ? "Inbox" : value === "unread" ? `Unread · ${countText(unreadCount)}` : value === "replied" ? "Replied" : "Archived"}
              </Link>
            ))}
          </nav>

          {error || sitesError ? (
            <section className="bmw-enquiries-empty" role="alert">
              <h2>Couldn't load your enquiries</h2>
              <p>Your saved messages haven't been changed. Check your connection and try again.</p>
              <Link className="sites-secondary-button" href={pageHref(displayPage)}>Try again</Link>
            </section>
          ) : invalidSiteFilter ? null : enquiries.length ? (
            <>
              <p className="sites-subtitle" aria-live="polite">
                {count === null ? "Showing results · total unavailable" : `Showing ${(displayPage - 1) * PAGE_SIZE + 1}–${Math.min(displayPage * PAGE_SIZE, total)} of ${total}`} {status === "all" ? "active" : status} enquiries
              </p>
              <div className="bmw-enquiries-list">
                {enquiries.map((item) => (
                  <article className={"bmw-enquiry-card" + (!item.read_at && !item.archived_at ? " bmw-enquiry-card--unread" : "")} key={item.id}>
                    <header>
                      <div className="bmw-enquiry-person"><h2>{item.name}</h2><p>{siteNames.get(item.site_id) ?? "Website details unavailable"}</p></div>
                      <div className="bmw-enquiry-meta">
                        <time dateTime={item.created_at}>{formatDate(item.created_at)}</time>
                        {!item.read_at && !item.archived_at ? <span className="bmw-enquiry-status bmw-enquiry-status--unread">Unread</span> : null}
                        {item.replied_at ? <span className="bmw-enquiry-status bmw-enquiry-status--replied">Replied</span> : null}
                        {item.archived_at ? <span className="bmw-enquiry-status">Archived</span> : null}
                      </div>
                    </header>
                    <EnquiryContactActions email={item.email} phone={item.phone} consentAt={item.consent_at} />
                    <p className="bmw-enquiry-preview">{item.message_preview || "No message provided."}</p>
                    <EnquiryMessage enquiryId={item.id} consentLabel={item.consent_at ? "Contact consent recorded · " + formatDate(item.consent_at) : "No contact consent recorded"} />
                    <EnquiryActions enquiryId={item.id} readAt={item.read_at} repliedAt={item.replied_at} archivedAt={item.archived_at} />
                  </article>
                ))}
              </div>
              {count !== null ? <nav className="bmw-enquiries-pagination" aria-label="Enquiry pages">
                {displayPage > 1 ? <Link className="sites-secondary-button" href={pageHref(displayPage - 1)}>Previous</Link> : <span />}
                <span>Page {displayPage} of {totalPages}</span>
                {displayPage < totalPages ? <Link className="sites-secondary-button" href={pageHref(displayPage + 1)}>Next</Link> : <span />}
              </nav> : null}
            </>
          ) : (
            <section className="bmw-enquiries-empty">
              <h2>{query || requestedSite ? "No matching enquiries" : status === "archived" ? "Nothing archived" : status === "unread" ? "You are all caught up" : status === "replied" ? "No replied enquiries yet" : "No enquiries yet"}</h2>
              <p>{query || requestedSite
                ? "Try another search or reset your filters."
                : status === "archived" ? "Enquiries you archive will appear here. You can restore them at any time."
                : status === "unread" ? "New enquiries will appear here when someone contacts you through a website."
                : status === "replied" ? "Mark an enquiry as replied after you have contacted the visitor."
                : "When a visitor sends a message through a supported website, it will appear here."}</p>
              <Link className="sites-secondary-button" href={query || requestedSite ? "/dashboard/enquiries" : "/dashboard"}>{query || requestedSite ? "Reset filters" : "View my websites"}</Link>
            </section>
          )}
        </div>
      </section>
    </main>
  );
}
