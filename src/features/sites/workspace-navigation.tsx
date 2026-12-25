"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { SignOutButton } from "@/features/auth/sign-out-button";
import { ThemeControl } from "@/features/theme/theme-control";
import "./workspace-navigation.css";

export function WorkspaceNavigation({ active, accountLabel = "Your account" }: { active: "sites" | "templates" | "enquiries" | "billing" | "settings"; accountLabel?: string }) {
  const [unreadCount, setUnreadCount] = useState<number | null>(null);

  useEffect(() => {
    let sequence = 0;
    let failures = 0;
    let retryAfter = 0;
    let lastSuccess = 0;
    let mounted = true;
    let controller: AbortController | null = null;
    const refreshCount = async (force = false) => {
      if (!mounted || controller || !navigator.onLine || (!force && (Date.now() < retryAfter || Date.now() - lastSuccess < 15000))) return;
      const requestSequence = ++sequence;
      const requestController = new AbortController();
      controller = requestController;
      const timeout = window.setTimeout(() => requestController.abort(), 8000);
      try {
        const response = await fetch("/api/dashboard/enquiries/unread-count", {
          cache: "no-store", signal: requestController.signal,
        });
        if (!response.ok) throw new Error("Unread count unavailable");
        const result = await response.json() as { unreadCount?: unknown };
        if (mounted && requestSequence === sequence && Number.isSafeInteger(result.unreadCount) && (result.unreadCount as number) >= 0) {
          setUnreadCount(result.unreadCount as number);
          failures = 0;
          retryAfter = 0;
          lastSuccess = Date.now();
        } else if (mounted) { throw new Error("Invalid unread count"); }
      } catch {
        if (mounted) {
          setUnreadCount(null);
          failures += 1;
          retryAfter = Date.now() + Math.min(300000, 15000 * 2 ** Math.min(failures, 5));
        }
      } finally {
        window.clearTimeout(timeout);
        if (controller === requestController) controller = null;
      }
    };
    const onVisibility = () => { if (document.visibilityState === "visible") void refreshCount(); };
    void refreshCount();
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") void refreshCount();
    }, 60000);
    const onFocus = () => void refreshCount();
    const onWorkflow = () => void refreshCount(true);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("bmw-enquiry-workflow-change", onWorkflow);
    let channel: BroadcastChannel | null = null;
    try { if (typeof BroadcastChannel !== "undefined") channel = new BroadcastChannel("bmw-enquiry-workflow"); } catch { /* Polling remains available. */ }
    const onBroadcast = () => void refreshCount(true);
    channel?.addEventListener("message", onBroadcast);
    return () => {
      mounted = false;
      sequence++;
      controller?.abort();
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("bmw-enquiry-workflow-change", onWorkflow);
      channel?.removeEventListener("message", onBroadcast);
      channel?.close();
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
        <Link className={active === "enquiries" ? "rail-link rail-link-active" : "rail-link"} href="/dashboard/enquiries" aria-current={active === "enquiries" ? "page" : undefined} aria-label={unreadCount === null ? "Enquiries, unread count unavailable" : unreadCount > 0 ? `Enquiries, ${unreadCount} unread` : "Enquiries"}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg> Enquiries {unreadCount !== null && unreadCount > 0 ? <span className="workspace-enquiry-count">{unreadCount > 99 ? "99+" : unreadCount}</span> : null}
        </Link>
        <Link className={active === "billing" ? "rail-link rail-link-active" : "rail-link"} href="/dashboard/billing" aria-current={active === "billing" ? "page" : undefined}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M5 5h14M5 9h14M8 5c6 0 6 8 0 8H5l10 7"/></svg> Billing &amp; Plans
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
