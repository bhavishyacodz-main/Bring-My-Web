import Link from "next/link";
import { SignOutButton } from "@/features/auth/sign-out-button";
import { requireUser } from "@/server/auth/require-user";
import { createClient } from "@/lib/supabase/server";
import "./workspace-navigation.css";

export async function WorkspaceNavigation({ active }: { active: "sites" | "templates" | "enquiries" | "billing" | "settings" }) {
  const user = await requireUser();
  const supabase = await createClient();
  const { count } = await supabase.from("site_enquiries")
    .select("id", { count: "exact", head: true })
    .eq("owner_id", user.id)
    .is("read_at", null)
    .is("archived_at", null);
  const unreadCount = count ?? 0;
  return (
    <aside className="workspace-rail" aria-label="Workspace navigation">
      <Link className="brand-lockup" href="/dashboard">
        <span className="brand-mark">B</span><span>BringMyWeb</span>
      </Link>
      <p className="rail-label">WORKSPACE</p>
      <nav className="workspace-rail-links" aria-label="Main">
        <Link className={active === "sites" ? "rail-link rail-link-active" : "rail-link"} href="/dashboard" aria-current={active === "sites" ? "page" : undefined}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="3" width="8" height="8" rx="1"/><rect x="3" y="13" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/></svg> My Sites
        </Link>
        <Link className={active === "templates" ? "rail-link rail-link-active" : "rail-link"} href="/templates" aria-current={active === "templates" ? "page" : undefined}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 5v14M5 12h14"/></svg> Template Gallery
        </Link>
        <Link className={active === "enquiries" ? "rail-link rail-link-active" : "rail-link"} href="/dashboard/enquiries" aria-current={active === "enquiries" ? "page" : undefined}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg> Enquiries {unreadCount > 0 ? <span className="workspace-enquiry-count">{unreadCount > 99 ? "99+" : unreadCount} new</span> : null}
        </Link>
        <Link className={active === "billing" ? "rail-link rail-link-active" : "rail-link"} href="/dashboard/billing" aria-current={active === "billing" ? "page" : undefined}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M5 5h14M5 9h14M8 5c6 0 6 8 0 8H5l10 7"/></svg> Billing & Plans
        </Link>
        <Link className={active === "settings" ? "rail-link rail-link-active" : "rail-link"} href="/dashboard/settings" aria-current={active === "settings" ? "page" : undefined}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.6a8 8 0 0 1-1.7 1l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.7-1l-1.7.6-1.4-2.4 1.4-1.1a7 7 0 0 1 0-2l-1.4-1.1 1.4-2.4 1.7.6a8 8 0 0 1 1.7-1l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.7 1l1.7-.6 1.4 2.4-1.4 1.1a7 7 0 0 1 0 2Z"/></svg> Account settings
        </Link>
      </nav>
      <div className="workspace-mobile-account"><span className="workspace-mobile-account-label">Your workspace</span><SignOutButton /></div>
      <div className="rail-bottom"><span className="rail-avatar">B</span><span className="rail-account">Your workspace</span><SignOutButton /></div>
    </aside>
  );
}
