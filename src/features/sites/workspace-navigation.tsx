"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { SignOutButton } from "@/features/auth/sign-out-button";
import { ThemeControl } from "@/features/theme/theme-control";
import "./workspace-navigation.css";

type WorkspaceDestination = "sites" | "templates" | "billing" | "affiliate" | "settings";
const destinations: Array<{ id: WorkspaceDestination; href: string; label: string; icon: ReactNode }> = [
  { id: "sites", href: "/dashboard", label: "My Sites", icon: <><rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="3" width="8" height="8" rx="1"/><rect x="3" y="13" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/></> },
  { id: "templates", href: "/templates", label: "Templates", icon: <><rect x="3" y="4" width="8" height="7" rx="1"/><rect x="13" y="4" width="8" height="7" rx="1"/><path d="M3 14h18v6H3z"/></> },
  { id: "billing", href: "/dashboard/billing", label: "Billing & Plans", icon: <path d="M5 5h14M5 9h14M8 5c6 0 6 8 0 8H5l10 7"/> },
  { id: "affiliate", href: "/dashboard/affiliate", label: "Affiliate", icon: <><circle cx="6" cy="12" r="3"/><circle cx="18" cy="5" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 10.5 6.8-4m-6.8 7 6.8 4"/></> },
  { id: "settings", href: "/dashboard/settings", label: "Account", icon: <><circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.6a8 8 0 0 1-1.7 1l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.7-1l-1.7.6-1.4-2.4 1.4-1.1a7 7 0 0 1 0-2l-1.4-1.1 1.4-2.4 1.7.6a8 8 0 0 1 1.7-1l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.7 1l1.7-.6 1.4 2.4-1.4 1.1a7 7 0 0 1 0 2Z"/></> },
];
function Brand() {
  return <Link className="brand-lockup" href="/dashboard" aria-label="BringMyWeb home"><span className="brand-mark" aria-hidden="true">B</span><span>BringMyWeb</span></Link>;
}
export function WorkspaceNavigation({ active, accountLabel = "Your account" }: { active: WorkspaceDestination; accountLabel?: string }) {
  const pathname = usePathname();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [isMobile, setIsMobile] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = useCallback(() => {
    const dialog = dialogRef.current;
    if (dialog?.open && dialog.matches(":modal")) dialog.close();
    setMenuOpen(false);
  }, []);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 900px)");
    const syncViewport = () => {
      setIsMobile(media.matches);
      if (!media.matches) {
        const dialog = dialogRef.current;
        if (dialog?.open && dialog.matches(":modal")) dialog.close();
        setMenuOpen(false);
      }
    };
    syncViewport();
    media.addEventListener("change", syncViewport);
    return () => media.removeEventListener("change", syncViewport);
  }, []);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !isMobile) return;
    if (menuOpen && !dialog.open) dialog.showModal();
    if (!menuOpen && dialog.open && dialog.matches(":modal")) dialog.close();
  }, [isMobile, menuOpen]);
  useEffect(() => {
    if (!isMobile || !menuOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, [isMobile, menuOpen]);
  useEffect(() => { closeMenu(); }, [pathname, closeMenu]);

  const navigation = <>
    <nav className="workspace-rail-links" aria-label="Main">
      {destinations.map((item) => <Link key={item.id} className={active === item.id ? "rail-link rail-link-active" : "rail-link"}
        href={item.href} aria-current={active === item.id ? "page" : undefined} onClick={isMobile ? closeMenu : undefined}>
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{item.icon}</svg>
        <span className="rail-link-label">{item.label}</span>
      </Link>)}
    </nav>
    <div className="workspace-rail-footer">
      <div className="workspace-appearance-row"><ThemeControl /></div>
      <div className="workspace-account-footer">
        <span className="workspace-account-label" title={accountLabel} aria-label={accountLabel}>{accountLabel}</span>
        <SignOutButton />
      </div>
    </div>
  </>;
  return <div className="workspace-navigation">
    <header className="workspace-mobile-header">
      <button className="workspace-menu-button" type="button" aria-label="Open navigation menu" aria-controls="workspace-navigation-dialog"
        aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}>
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 6h16M4 12h16M4 18h16"/></svg>
      </button>
      <Brand />
      <span className="workspace-mobile-current">{destinations.find((item) => item.id === active)?.label}</span>
    </header>
    <dialog id="workspace-navigation-dialog" ref={dialogRef} className="workspace-navigation-dialog" open={!isMobile}
      role={isMobile ? "dialog" : "presentation"} aria-label={isMobile ? "Workspace navigation" : undefined}
      onCancel={(event) => { event.preventDefault(); closeMenu(); }}
      onClick={(event) => { if (event.target === dialogRef.current) closeMenu(); }}
      onClose={() => setMenuOpen(false)}>
      <aside className="workspace-rail" aria-label="Account navigation">
        <div className="workspace-rail-heading"><Brand /><button className="workspace-menu-close" type="button" aria-label="Close navigation menu" onClick={closeMenu}>
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="m6 6 12 12M18 6 6 18"/></svg>
        </button></div>
        {navigation}
      </aside>
    </dialog>
  </div>;
}
