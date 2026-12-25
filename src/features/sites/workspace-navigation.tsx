"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { SignOutButton } from "@/features/auth/sign-out-button";
import "./workspace-navigation.css";

export function WorkspaceNavigation({ active }: { active: "sites" | "templates" | "enquiries" | "billing" | "settings" }) {
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    let activeRequest = true;
    const controller = new AbortController();
    const refreshCount = () => {
      fetch("/api/dashboard/enquiries/unread-count", { cache: "no-store", signal: controller.signal })
        .then(async (response) => {
          if (!response.ok) return null;
          return await response.json() as { unreadCount?: number };
        })
        .then((result) => {
          if (activeRequest && typeof result?.unreadCount === "number" && Number.isFinite(result.unreadCount)) {
            setUnreadCount(Math.max(0, result.unreadCount));
          }
        })
        .catch(() => undefined);
    };
    refreshCount();
    window.addEventListener("bmw-enquiry-workflow-change", refreshCount);
    return () => {
      activeRequest = false;
      controller.abort();
      window.removeEventListener("bmw-enquiry-workflow-change", refreshCount);
    };
  }, []);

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
        <Link className={active === "enquiries" ? "rail-link rail-link-active" : "rail-link"} href="/dashboard/enquiries" aria-current={active === "enquiries" ? "page" : undefined}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg> Enquiries {unreadCount > 0 ? <span className="workspace-enquiry-count">{unreadCount > 99 ? "99+" : unreadCount} new</span> : null}
        </Link>
        <Link className={active === "billing" ? "rail-link rail-link-active" : "rail-link"} href="/dashboard/billing" aria-current={active === "billing" ? "page" : undefined}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M5 5h14M5 9h14M8 5c6 0 6 8 0 8H5l10 7"/></svg> Billing &amp; Plans
        </Link>
        <Link className={active === "settings" ? "rail-link rail-link-active" : "rail-link"} href="/dashboard/settings" aria-current={active === "settings" ? "page" : undefined}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.6a8 8 0 0 1-1.7 1l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.7-1l-1.7.6-1.4-2.4 1.4-1.1a7 7 0 0 1 0-2l-1.4-1.1 1.4-2.4 1.7.6a8 8 0 0 1 1.7-1l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.7 1l1.7-.6 1.4 2.4-1.4 1.1a7 7 0 0 1 0 2Z"/></svg> Account
        </Link>
      </nav>
      <div className="workspace-mobile-account"><span className="workspace-mobile-account-label">Your account</span><SignOutButton /></div>
      <div className="rail-bottom"><span className="rail-avatar" aria-hidden="true">U</span><span className="rail-account">Your account</span><SignOutButton /></div>
    </aside>
  );
}
