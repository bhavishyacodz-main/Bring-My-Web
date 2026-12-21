import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/server/auth/require-user";
import { createClient } from "@/lib/supabase/server";
import { WorkspaceNavigation } from "@/features/sites/workspace-navigation";

export const metadata: Metadata = { title: "Enquiries" };
export const dynamic = "force-dynamic";

type Enquiry = {
  id: string;
  site_id: string;
  name: string;
  email: string;
  phone: string;
  message: string;
  created_at: string;
  consent_at: string;
};

export default async function EnquiriesPage() {
  const user = await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("site_enquiries")
    .select("id, site_id, name, email, phone, message, created_at, consent_at")
    .eq("owner_id", user.id)
    .order("created_at", { ascending: false })
    .limit(200);

  const enquiries = (data ?? []) as Enquiry[];
  const siteIds = [...new Set(enquiries.map((item) => item.site_id))];
  const siteNames = new Map<string, string>();
  if (!error && siteIds.length) {
    const { data: sites } = await supabase.from("sites").select("id, name").eq("user_id", user.id).in("id", siteIds);
    for (const site of sites ?? []) siteNames.set(site.id, site.name);
  }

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
              <p className="sites-subtitle">Messages submitted through enquiry forms on your published websites.</p>
            </div>
            <Link className="sites-secondary-button" href="/dashboard">Back to My Sites</Link>
          </div>
          {error ? (
            <section className="bmw-enquiries-empty" role="status">
              <h2>Enquiry inbox is not available yet</h2>
              <p>The enquiry storage migration must be applied to the connected database before new messages can appear here. No website or draft data has been changed.</p>
            </section>
          ) : enquiries.length ? (
            <div className="bmw-enquiries-list">
              {enquiries.map((item) => (
                <article className="bmw-enquiry-card" key={item.id}>
                  <header>
                    <div><h2>{item.name}</h2><p>{siteNames.get(item.site_id) ?? "Your website"}</p></div>
                    <time dateTime={item.created_at}>{new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(item.created_at))}</time>
                  </header>
                  <div className="bmw-enquiry-contact">
                    {item.email ? <a href={"mailto:" + item.email}>{item.email}</a> : null}
                    {item.phone ? <a href={"tel:" + item.phone}>{item.phone}</a> : null}
                  </div>
                  {item.message ? <p className="bmw-enquiry-message">{item.message}</p> : <p className="bmw-enquiry-message bmw-enquiry-message-empty">No message provided.</p>}
                  <small className="bmw-enquiry-consent">Contact consent recorded · {new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(item.consent_at))}</small>
                  <Link href={"/dashboard/sites/" + encodeURIComponent(item.site_id) + "/edit"}>Open website editor</Link>
                </article>
              ))}
            </div>
          ) : (
            <section className="bmw-enquiries-empty">
              <h2>No enquiries yet</h2>
              <p>When a visitor submits an enquiry form on a published website that supports inbox delivery, their message will appear here.</p>
              <Link className="sites-primary-button" href="/templates">Explore templates</Link>
            </section>
          )}
        </div>
      </section>
    </main>
  );
}
