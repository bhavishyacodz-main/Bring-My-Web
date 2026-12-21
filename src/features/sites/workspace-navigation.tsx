import Link from "next/link";
import { SignOutButton } from "@/features/auth/sign-out-button";

export function WorkspaceNavigation({ active }: { active: "sites" | "templates" | "enquiries" | "billing" }) {
  return (
    <aside className="workspace-rail" aria-label="Workspace navigation">
      <Link className="brand-lockup" href="/dashboard">
        <span className="brand-mark">B</span><span>BringMyWeb</span>
      </Link>
      <p className="rail-label">WORKSPACE</p>
      <nav className="workspace-rail-links" aria-label="Main">
        <Link className={active === "sites" ? "rail-link rail-link-active" : "rail-link"} href="/dashboard" aria-current={active === "sites" ? "page" : undefined}>
          <span aria-hidden="true">▦</span> My Sites
        </Link>
        <Link className={active === "templates" ? "rail-link rail-link-active" : "rail-link"} href="/templates" aria-current={active === "templates" ? "page" : undefined}>
          <span aria-hidden="true">＋</span> Template Gallery
        </Link>
        <Link className={active === "enquiries" ? "rail-link rail-link-active" : "rail-link"} href="/dashboard/enquiries" aria-current={active === "enquiries" ? "page" : undefined}>
          <span aria-hidden="true">✉</span> Enquiries
        </Link>
        <Link className={active === "billing" ? "rail-link rail-link-active" : "rail-link"} href="/dashboard/billing" aria-current={active === "billing" ? "page" : undefined}>
          <span aria-hidden="true">₹</span> Billing & Plans
        </Link>
      </nav>
      <div className="rail-bottom"><span className="rail-avatar">B</span><span className="rail-account">Your workspace</span><SignOutButton /></div>
    </aside>
  );
}
