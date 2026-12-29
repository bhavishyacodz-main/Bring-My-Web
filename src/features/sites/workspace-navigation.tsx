"use client";

import Link from "next/link";
import { SignOutButton } from "@/features/auth/sign-out-button";
import { ThemeControl } from "@/features/theme/theme-control";
import "./workspace-navigation.css";

export function WorkspaceNavigation({ active, accountLabel = "Your account" }: { active: "sites" | "templates" | "billing" | "affiliate" | "settings"; accountLabel?: string }) {
  return (
    <aside className="workspace-rail" aria-label="Account navigation">
      <Link className="brand-lockup" href="/dashboard" aria-label="BringMyWeb home">
        <span className="brand-mark">B</span><span>BringMyWeb</span>
      </Link>
      <nav className="workspace-rail-links" aria-label="Main">
        <Link className={active === "sites" ? "rail-link rail-link-active" : "rail-link"} href="/dashboard" aria-current={active === "sites" ? "page" : undefined}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="3" width="8" height="8" rx="1"/><rect x="3" y="13" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/></svg> My Sites
        </Link>
        <Link className={active === "templates" ? "rail-link rail-link-active" : "rail-link"} href="/templates" aria-current={active === "templates" ? "page" : undefined}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="4" width="8" height="7" rx="1"/><rect x="13" y="4" width="8" height="7" rx="1"/><path d="M3 14h18v6H3z"/></svg> Templates
        </Link>
        <Link className={active === "billing" ? "rail-link rail-link-active" : "rail-link"} href="/dashboard/billing" aria-current={active === "billing" ? "page" : undefined}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M5 5h14M5 9h14M8 5c6 0 6 8 0 8H5l10 7"/></svg> <b className="rail-billing-label">Billing &amp; Plans</b><b className="rail-billing-short">Billing</b>
        </Link>
        <Link className={active === "affiliate" ? "rail-link rail-link-active" : "rail-link"} href="/dashboard/affiliate" aria-current={active === "affiliate" ? "page" : undefined}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="6" cy="12" r="3"/><circle cx="18" cy="5" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 10.5 6.8-4m-6.8 7 6.8 4"/></svg> Affiliate
        </Link>
        <Link className={active === "settings" ? "rail-link rail-link-active" : "rail-link"} href="/dashboard/settings" aria-current={active === "settings" ? "page" : undefined}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.6a8 8 0 0 1-1.7 1l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.7-1l-1.7.6-1.4-2.4 1.4-1.1a7 7 0 0 1 0-2l-1.4-1.1 1.4-2.4 1.7.6a8 8 0 0 1 1.7-1l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.7 1l1.7-.6 1.4 2.4-1.4 1.1a7 7 0 0 1 0 2Z"/></svg> Account
        </Link>
      </nav>
      <div className="workspace-appearance-row"><ThemeControl /></div>
      <div className="workspace-account-footer"><span className="workspace-account-label" title={accountLabel}>{accountLabel}</span><SignOutButton /></div>
    </aside>
  );
}
