import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/server/auth/require-user";
import { createClient } from "@/lib/supabase/server";
import { WorkspaceNavigation } from "@/features/sites/workspace-navigation";
import { resolveEnquirySiteFilter } from "@/features/sites/enquiry-query";

export const metadata: Metadata = { title: "Enquiries" };
export const dynamic = "force-dynamic";

type Enquiry = {
  id: string; site_id: string; name: string; email: string; phone: string;
  message: string; created_at: string; consent_at: string;
};

const PAGE_SIZE = 50;
const formatDate = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(date);
};

export default async function EnquiriesPage({ searchParams }: {
  searchParams: Promise<{ page?: string | string[]; site?: string | string[]; q?: string | string[]; sort?: string | string[] }>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const requestedPage = Number(typeof params.page === "string" ? params.page : "1");
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0
    ? Math.min(requestedPage, 1000)
    : 1;
  const query = (typeof params.q === "string" ? params.q : "").trim().slice(0, 100);
  const sort = params.sort === "oldest" ? "oldest" : "newest";
  const isEmailSearch = query.length <= 100 &&
    /^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9](?:[A-Z0-9-]*[A-Z0-9])?(?:\.[A-Z0-9](?:[A-Z0-9-]*[A-Z0-9])?)+$/i.test(query);
  const safeEmailSearch = isEmailSearch
    ? query.replace(/[\\%_]/g, (character) => "\\" + character)
    : "";
  const safeQuery = isEmailSearch ? "" : query.replace(/[^\p{L}\p{N}\s@+._-]/gu, " ").replace(/\s+/g, " ").trim();
  const supabase = await createClient();

  const { data: ownedSites, error: sitesError } = await supabase
     .from("sites").select("id, name, template_id").eq("user_id", user.id).order("name");
  const sites = ownedSites ?? [];
  const siteNames = new Map(sites.map((site) => [site.id, site.name]));
  const enquirySites = sites.filter((site) => site.template_id === "tpl_skillbridge_education_v1" || site.template_id === "tpl_biostudio_v1" || site.template_id === "tpl_gym_membership_manager_v1");
  const { siteId: requestedSite, invalid: invalidSiteFilter } = resolveEnquirySiteFilter(
    params.site,
    enquirySites.map((site) => site.id),
  );

  let enquiryQuery = supabase.from("site_enquiries")
    .select("id, site_id, name, email, phone, message, created_at, consent_at", { count: "exact" })
    .eq("owner_id", user.id)
     .order("created_at", { ascending: sort === "oldest" })
    .order("id", { ascending: true })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (requestedSite) enquiryQuery = enquiryQuery.eq("site_id", requestedSite);
  else if (invalidSiteFilter) enquiryQuery = enquiryQuery.eq("site_id", "00000000-0000-0000-0000-000000000000");
  if (isEmailSearch) enquiryQuery = enquiryQuery.ilike("email", safeEmailSearch);
  else if (safeQuery) enquiryQuery = enquiryQuery.or(
    `name.ilike.%${safeQuery}%,email.ilike.%${safeQuery}%,phone.ilike.%${safeQuery}%,message.ilike.%${safeQuery}%`
  );
  let { data, error, count } = await enquiryQuery;
  const total = count ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const effectivePage = Math.min(page, totalPages);
  if (!error && effectivePage !== page) {
    const correctedQuery = supabase.from("site_enquiries")
      .select("id, site_id, name, email, phone, message, created_at, consent_at")
      .eq("owner_id", user.id)
      .order("created_at", { ascending: sort === "oldest" })
      .order("id", { ascending: true })
      .range((effectivePage - 1) * PAGE_SIZE, effectivePage * PAGE_SIZE - 1);
    let corrected = correctedQuery;
    if (requestedSite) corrected = corrected.eq("site_id", requestedSite);
    else if (invalidSiteFilter) corrected = corrected.eq("site_id", "00000000-0000-0000-0000-000000000000");
    if (isEmailSearch) corrected = corrected.ilike("email", safeEmailSearch);
    else if (safeQuery) corrected = corrected.or(
      `name.ilike.%${safeQuery}%,email.ilike.%${safeQuery}%,phone.ilike.%${safeQuery}%,message.ilike.%${safeQuery}%`
    );
    const result = await corrected;
    data = result.data;
    error = result.error;
    count = result.count;
  }
  const enquiries = (data ?? []) as Enquiry[];
  const displayPage = effectivePage;
  const displayTotal = count ?? total;
  const base = new URLSearchParams();
  if (typeof params.site === "string" && params.site) base.set("site", params.site);
  else if (Array.isArray(params.site)) params.site.forEach((siteId) => base.append("site", siteId));
  if (query) base.set("q", query);
  if (sort !== "newest") base.set("sort", sort);
  const pageHref = (nextPage: number) => {
    const params = new URLSearchParams(base);
    params.set("page", String(nextPage));
    return "/dashboard/enquiries?" + params.toString();
  };

  return (
    <main className="workspace-shell workspace-shell-light">
      <WorkspaceNavigation active="enquiries" />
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
              <p className="sites-subtitle">Messages submitted through your published websites, including Gym Membership Manager.</p>
            </div>
            <Link className="sites-secondary-button" href="/dashboard">Back to My Sites</Link>
          </div>
          {sitesError ? (
            <section className="bmw-enquiries-empty" role="alert">
              <h2>Website details could not be loaded</h2>
              <p>Your enquiry records have not been changed. Refresh the page to retry loading website names and filters.</p>
              <Link className="sites-secondary-button" href="/dashboard/enquiries">Retry</Link>
            </section>
          ) : null}
          {invalidSiteFilter ? (
            <p className="form-message form-error" role="alert">That website filter is unavailable or is not one of your published websites. No other website&apos;s enquiries have been substituted.</p>
          ) : null}
          <form className="bmw-enquiries-toolbar" action="/dashboard/enquiries" method="get">
            <label>Search enquiries
              <input type="search" name="q" maxLength={100} defaultValue={query} placeholder="Name, email, phone or message" />
            </label>
            <label>Website
              <select name="site" defaultValue={requestedSite}>
                <option value="">All published websites</option>
                {enquirySites.map((site) => <option key={site.id} value={site.id}>{site.name}</option>)}
              </select>
            </label>
            <label>Sort by
              <select name="sort" defaultValue={sort}>
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
              </select>
            </label>
            <button className="sites-secondary-button" type="submit">Apply filters</button>
            {query || requestedSite || invalidSiteFilter ? <Link className="sites-secondary-button" href="/dashboard/enquiries">Clear</Link> : null}
          </form>
          {error ? (
            <section className="bmw-enquiries-empty" role="alert">
              <h2>Could not load the enquiry inbox</h2>
              <p>The request failed. Check your connection and workspace access, then retry. This does not necessarily mean a database migration is missing.</p>
              <Link className="sites-secondary-button" href={pageHref(page)}>Retry loading</Link>
            </section>
          ) : enquiries.length ? (
            <>
              <p className="sites-subtitle" aria-live="polite">Showing {(displayPage - 1) * PAGE_SIZE + 1}–{Math.min(displayPage * PAGE_SIZE, displayTotal)} of {displayTotal} enquiries</p>
              <div className="bmw-enquiries-list">
                {enquiries.map((item) => (
                  <article className="bmw-enquiry-card" key={item.id}>
                    <header>
                      <div><h2>{item.name}</h2><p>{siteNames.get(item.site_id) ?? "Website details unavailable"}</p></div>
                      <time dateTime={item.created_at}>{formatDate(item.created_at)}</time>
                    </header>
                    <div className="bmw-enquiry-contact">
                      {item.email ? <a href={"mailto:" + item.email}>{item.email}</a> : null}
                      {item.phone ? <a href={"tel:" + item.phone}>{item.phone}</a> : null}
                    </div>
                    {item.message ? <p className="bmw-enquiry-message">{item.message}</p> : <p className="bmw-enquiry-message bmw-enquiry-message-empty">No message provided.</p>}
                    <small className="bmw-enquiry-consent">Contact consent recorded · {formatDate(item.consent_at)}</small>
                    <Link href={"/dashboard/sites/" + encodeURIComponent(item.site_id) + "/edit"}>Open website editor</Link>
                  </article>
                ))}
              </div>
              <nav className="bmw-enquiries-pagination" aria-label="Enquiry pages">
                {displayPage > 1 ? <Link className="sites-secondary-button" href={pageHref(displayPage - 1)}>Previous</Link> : <span />}
                <span>Page {displayPage} of {totalPages}</span>
                {displayPage < totalPages ? <Link className="sites-secondary-button" href={pageHref(displayPage + 1)}>Next</Link> : <span />}
              </nav>
            </>
          ) : (
            <section className="bmw-enquiries-empty">
              <h2>{query || requestedSite || invalidSiteFilter ? "No matching enquiries" : "No enquiries yet"}</h2>
              <p>{query || requestedSite || invalidSiteFilter
                ? "Try a different search term or clear the website filter."
                : "When someone submits an enquiry on your published website, their message will appear here. Check that your website is published and its enquiry form is enabled."}</p>
              {query || requestedSite || invalidSiteFilter
                ? <Link className="sites-secondary-button" href="/dashboard/enquiries">Clear filters</Link>
                : <Link className="sites-primary-button" href="/dashboard">Inspect your websites</Link>}
            </section>
          )}
        </div>
      </section>
    </main>
  );
}
