import { Buffer } from "node:buffer";
import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/server/auth/require-user";
import { createClient } from "@/lib/supabase/server";
import { WorkspaceNavigation } from "@/features/sites/workspace-navigation";
import { EnquiryFilters } from "@/features/sites/enquiry-filters";
import { EnquiryActions, EnquiryContactActions } from "@/features/sites/enquiry-actions";
import { EnquiryMessage } from "@/features/sites/enquiry-message";
import { templateSupportsEnquiries } from "@/features/templates/template-registry";
import { selectNearestBackwardPage } from "@/features/sites/enquiry-pagination";
import "./enquiries.css";

export const metadata: Metadata = { title: "Enquiries" };
export const dynamic = "force-dynamic";

type Enquiry = {
  id: string; site_id: string; name: string; email: string; phone: string; message_preview: string;
  created_at: string; consent_at: string | null;
  read_at: string | null; replied_at: string | null; archived_at: string | null;
};
type Status = "all" | "unread" | "replied" | "archived";
type Summary = {
  active_count: number; unread_count: number; replied_count: number; archived_count: number;
  historical_site_ids: string[];
};
type EnquiryCursor = { createdAt: string; id: string };
const PAGE_SIZE = 25;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const enquiryDateFormatter = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata",
});
function formatDate(value: string | null) {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date unavailable" : enquiryDateFormatter.format(date);
}
function countUnavailable(value: number | null, unavailable: boolean) {
  return unavailable || !Number.isSafeInteger(value) || (value as number) < 0;
}
function countText(value: number | null, unavailable: boolean) {
  return countUnavailable(value, unavailable) ? "—" : String(value);
}
function escapePostgrestSearch(value: string) {
  return value.replace(/\\/g, "\\\\").replace(/([,()%_])/g, "\\$1");
}
function parseCursor(value: string | string[] | undefined): EnquiryCursor | null {
  if (typeof value !== "string" || value.length > 512) return null;
  try {
    const parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as Record<string, unknown>;
    if (typeof parsed.createdAt !== "string" || !Number.isFinite(Date.parse(parsed.createdAt)) ||
        typeof parsed.id !== "string" || !UUID_PATTERN.test(parsed.id)) return null;
    return { createdAt: parsed.createdAt, id: parsed.id };
  } catch {
    return null;
  }
}
function encodeCursor(enquiry: Pick<Enquiry, "created_at" | "id">) {
  return Buffer.from(JSON.stringify({ createdAt: enquiry.created_at, id: enquiry.id })).toString("base64url");
}

export default async function EnquiriesPage({ searchParams }: {
  searchParams: Promise<{ after?: string | string[]; before?: string | string[]; site?: string | string[]; q?: string | string[]; sort?: string | string[]; status?: string | string[] }>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const query = (typeof params.q === "string" ? params.q : "").trim();
  const invalidSearch = Array.isArray(params.q) || query.length > 100 || /[\x00-\x1F\x7F]/.test(query);
  const safeQuery = invalidSearch ? "" : escapePostgrestSearch(query);
  const sort = params.sort === "oldest" ? "oldest" : "newest";
  const status: Status = params.status === "unread" || params.status === "replied" || params.status === "archived" ? params.status : "all";
  const siteParam = typeof params.site === "string" ? params.site : "";
  const repeatedSiteFilter = Array.isArray(params.site);
  const afterCursor = parseCursor(params.after);
  const beforeCursor = parseCursor(params.before);
  const invalidCursor = Boolean(params.after || params.before) &&
    ((!afterCursor && Boolean(params.after)) || (!beforeCursor && Boolean(params.before)) || Boolean(afterCursor && beforeCursor));
  const activeCursor = invalidCursor ? null : beforeCursor ?? afterCursor;
  const isBackward = Boolean(beforeCursor && !invalidCursor);
  const supabase = await createClient();

  const { data: ownedSites, error: sitesError } = await supabase
    .from("sites").select("id, name, template_id").eq("user_id", user.id).order("name");
  if (sitesError) console.error("[enquiries.sites]", { code: sitesError.code ?? "UNKNOWN", message: sitesError.message.slice(0, 240) });
  const sites = ownedSites ?? [];
  const siteNames = new Map(sites.map((site) => [site.id, site.name]));
  const candidateSite = siteParam && sites.some((site) => site.id === siteParam) ? siteParam : null;
  const invalidOwnedSite = repeatedSiteFilter || Boolean(siteParam && !candidateSite);

  const { data: summaryRows, error: summaryError } = await supabase.rpc("get_site_enquiry_summary", {
    p_site_id: candidateSite,
  });
  if (summaryError) console.error("[enquiries.summary]", { code: summaryError.code ?? "UNKNOWN", message: summaryError.message.slice(0, 240) });
  const summary = (summaryRows?.[0] ?? null) as Summary | null;
  const historicalSiteIds = new Set(summary?.historical_site_ids ?? []);
  const enquirySites = sites.filter((site) =>
    templateSupportsEnquiries(site.template_id) || historicalSiteIds.has(site.id)
  );
  const filterableSites = summaryError ? sites : enquirySites;
  const requestedSite = candidateSite && (summaryError || enquirySites.some((site) => site.id === candidateSite))
    ? candidateSite : null;
  const invalidSiteFilter = invalidOwnedSite || Boolean(siteParam && candidateSite && !summaryError && !requestedSite);
  const countsUnavailable = Boolean(summaryError || !summary || invalidSiteFilter);
  const activeCount = summary?.active_count ?? null;
  const unreadCount = summary?.unread_count ?? null;
  const repliedCount = summary?.replied_count ?? null;
  const archivedCount = summary?.archived_count ?? null;

  const buildQuery = () => {
    let result = supabase.from("site_enquiries")
      .select("id, site_id, name, email, phone, message_preview, created_at, consent_at, read_at, replied_at, archived_at")
      .eq("owner_id", user.id);
    if (requestedSite) result = result.eq("site_id", requestedSite);
    if (status === "unread") result = result.is("read_at", null).is("archived_at", null);
    else if (status === "replied") result = result.not("replied_at", "is", null).is("archived_at", null);
    else if (status === "archived") result = result.not("archived_at", "is", null);
    else result = result.is("archived_at", null);

    const logic: string[] = [];
    if (safeQuery) {
      logic.push(`or(name.ilike.%${safeQuery}%,email.ilike.%${safeQuery}%,phone.ilike.%${safeQuery}%,message.ilike.%${safeQuery}%)`);
    }
    if (activeCursor) {
      const dateOperator = isBackward
        ? (sort === "newest" ? "gt" : "lt")
        : (sort === "newest" ? "lt" : "gt");
      const idOperator = isBackward ? "lt" : "gt";
      logic.push(`or(created_at.${dateOperator}.${activeCursor.createdAt},and(created_at.eq.${activeCursor.createdAt},id.${idOperator}.${activeCursor.id}))`);
    }
    if (logic.length === 1) result = result.or(logic[0].slice(3, -1));
    else if (logic.length > 1) result = result.or(`and(${logic.join(",")})`);

    result = result
      .order("created_at", { ascending: isBackward ? sort === "newest" : sort === "oldest" })
      .order("id", { ascending: !isBackward });
    return result;
  };

  let enquiries: Enquiry[] = [];
  let error: unknown = null;
  let hasPrevious = false;
  let hasNext = false;
  if (!invalidSiteFilter && !sitesError && !invalidSearch) {
    const result = await buildQuery().range(0, PAGE_SIZE);
    error = result.error;
    if (result.error) console.error("[enquiries.inbox]", { code: result.error.code ?? "UNKNOWN", message: result.error.message.slice(0, 240) });
    const rows = (result.data ?? []) as Enquiry[];
    if (!error) {
      if (isBackward) {
        hasPrevious = rows.length > PAGE_SIZE;
        enquiries = hasPrevious
          ? selectNearestBackwardPage(rows, PAGE_SIZE)
          : [...rows].reverse();
        hasNext = enquiries.length > 0;
      } else {
        hasPrevious = Boolean(afterCursor);
        hasNext = rows.length > PAGE_SIZE;
        enquiries = rows.slice(0, PAGE_SIZE);
      }
    }
  }

  const base = new URLSearchParams();
  if (requestedSite) base.set("site", requestedSite);
  if (query) base.set("q", query);
  if (sort !== "newest") base.set("sort", sort);
  if (status !== "all") base.set("status", status);
  const hrefWith = (key?: "after" | "before", value?: string) => {
    const next = new URLSearchParams(base);
    if (key && value) next.set(key, value);
    return "/dashboard/enquiries" + (next.size ? "?" + next.toString() : "");
  };
  const refreshParams = new URLSearchParams(base);
  if (!invalidCursor && typeof params.after === "string" && afterCursor) refreshParams.set("after", params.after);
  if (!invalidCursor && typeof params.before === "string" && beforeCursor) refreshParams.set("before", params.before);
  const refreshHref = "/dashboard/enquiries" + (refreshParams.size ? "?" + refreshParams.toString() : "");
  const tabHref = (nextStatus: Status) => {
    const next = new URLSearchParams(base);
    if (nextStatus === "all") next.delete("status");
    else next.set("status", nextStatus);
    return "/dashboard/enquiries" + (next.size ? "?" + next.toString() : "");
  };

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
            <Link className="sites-secondary-button" href={refreshHref}>Refresh enquiries</Link>
          </div>
          {sitesError ? <section className="bmw-enquiries-empty" role="alert">
            <h2>Website details could not be loaded</h2>
            <p>Your enquiry records have not been changed. Refresh the page to try again.</p>
          </section> : null}
          {summaryError ? <p className="form-message form-error" role="status">Some enquiry totals or older website associations are temporarily unavailable. Your inbox remains private and owner-filtered. Use Refresh to try again.</p> : null}
          {invalidCursor ? <p className="form-message form-error" role="status">That page link is invalid or expired. Showing the latest matching enquiries instead.</p> : null}
          {invalidSiteFilter ? <section className="form-message form-error" role="alert">
            <p>That website filter is unavailable. Choose one of your websites or reset filters.</p>
            <Link href="/dashboard/enquiries">Reset filters</Link>
          </section> : null}

          <div className="bmw-enquiries-stats" aria-label="Enquiry summary">
            <Link className="bmw-enquiries-stat" href={tabHref("all")} aria-label="Filter to active enquiries" aria-current={status === "all" ? "page" : undefined}>
              <span>Active enquiries</span><strong>{countText(activeCount, countsUnavailable)}</strong>
              {countUnavailable(activeCount, countsUnavailable) ? <small className="bmw-enquiries-unavailable">Not available</small> : null}
            </Link>
            <Link className="bmw-enquiries-stat" href={tabHref("unread")} aria-label="Filter to unread enquiries" aria-current={status === "unread" ? "page" : undefined}>
              <span>Unread <small>(within active)</small></span><strong>{countText(unreadCount, countsUnavailable)}</strong>
              {countUnavailable(unreadCount, countsUnavailable) ? <small className="bmw-enquiries-unavailable">Not available</small> : null}
            </Link>
            <Link className="bmw-enquiries-stat" href={tabHref("replied")} aria-label="Filter to replied enquiries" aria-current={status === "replied" ? "page" : undefined}>
              <span>Replied <small>(within active)</small></span><strong>{countText(repliedCount, countsUnavailable)}</strong>
              {countUnavailable(repliedCount, countsUnavailable) ? <small className="bmw-enquiries-unavailable">Not available</small> : null}
            </Link>
            <Link className="bmw-enquiries-stat" href={tabHref("archived")} aria-label="Filter to archived enquiries" aria-current={status === "archived" ? "page" : undefined}>
              <span>Archived</span><strong>{countText(archivedCount, countsUnavailable)}</strong>
              {countUnavailable(archivedCount, countsUnavailable) ? <small className="bmw-enquiries-unavailable">Not available</small> : null}
            </Link>
          </div>

          <EnquiryFilters sites={filterableSites} query={query} site={requestedSite ?? ""} sort={sort} />

          <nav className="bmw-enquiries-tabs" aria-label="Filter enquiries">
            {(["all", "unread", "replied", "archived"] as Status[]).map((value) => (
              <Link key={value} href={tabHref(value)} aria-current={status === value ? "page" : undefined}>
                {value === "all" ? "Inbox" : value === "unread" ? (countUnavailable(unreadCount, countsUnavailable) ? "Unread" : `Unread · ${unreadCount}`) : value === "replied" ? "Replied" : "Archived"}
              </Link>
            ))}
          </nav>

          {invalidSearch ? (
            <section className="bmw-enquiries-empty" role="alert">
              <h2>Search needs attention</h2>
              <p>Use one search value with 100 characters or fewer and no control characters. Your search text has been preserved where possible.</p>
            </section>
          ) : error || sitesError ? (
            <section className="bmw-enquiries-empty" role="alert">
              <h2>Couldn&apos;t load your enquiries</h2>
              <p>Your saved messages haven&apos;t been changed. The server could not return your enquiries. Refresh to try again.</p>
            </section>
          ) : invalidSiteFilter ? null : enquiries.length ? (
            <>
              <p className="sites-subtitle" aria-live="polite">
                Showing {enquiries.length}{hasNext ? "+" : ""} {query ? "matching" : status === "all" ? "active" : status} enquiries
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
              {hasPrevious || hasNext ? <nav className="bmw-enquiries-pagination" aria-label="Enquiry pages">
                {hasPrevious && enquiries.length ? <Link className="sites-secondary-button" href={hrefWith("before", encodeCursor(enquiries[0]))}>Previous</Link> : <span />}
                <span>Showing {enquiries.length} enquiries on this page</span>
                {hasNext && enquiries.length ? <Link className="sites-secondary-button" href={hrefWith("after", encodeCursor(enquiries[enquiries.length - 1]))}>Next</Link> : <span />}
              </nav> : null}
            </>
          ) : (
            <section className="bmw-enquiries-empty">
              <h2>{activeCursor ? "No enquiries at this position" : query || requestedSite ? "No matching enquiries" : status === "archived" ? "Nothing archived" : status === "unread" ? "You are all caught up" : status === "replied" ? "No replied enquiries yet" : "No enquiries yet"}</h2>
              <p>{activeCursor
                ? "The inbox may have changed since you opened this page. Return to the latest results."
                : query || requestedSite
                ? "Try another search or reset your filters."
                : status === "archived" ? "Enquiries you archive will appear here. You can restore them at any time."
                : status === "unread" ? "New enquiries will appear here when someone contacts you through a website."
                : status === "replied" ? "Mark an enquiry as replied after you have contacted the visitor."
                : "When a visitor sends a message through a supported website, it will appear here."}</p>
              <Link className="sites-secondary-button" href={query || requestedSite || activeCursor ? "/dashboard/enquiries" : "/dashboard"}>{query || requestedSite || activeCursor ? "Return to inbox" : "View my websites"}</Link>
            </section>
          )}
        </div>
      </section>
    </main>
  );
}
