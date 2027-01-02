"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { CreditCard, LayoutGrid, LayoutTemplate, Menu, Settings, UsersRound, X, type LucideIcon } from "lucide-react";
import { SignOutButton } from "@/features/auth/sign-out-button";
import { ThemeControl } from "@/features/theme/theme-control";
import "./workspace-navigation.css";

type WorkspaceDestination = "sites" | "templates" | "billing" | "affiliate" | "settings";
const destinations: Array<{ id: WorkspaceDestination; href: string; label: string; icon: LucideIcon }> = [
  { id: "sites", href: "/dashboard", label: "My Sites", icon: LayoutGrid },
  { id: "templates", href: "/templates", label: "Templates", icon: LayoutTemplate },
  { id: "billing", href: "/dashboard/billing", label: "Billing & Plans", icon: CreditCard },
  { id: "affiliate", href: "/dashboard/affiliate", label: "Affiliate", icon: UsersRound },
  { id: "settings", href: "/dashboard/settings", label: "Account", icon: Settings },
];

function Brand({ onClick }: { onClick?: () => void }) {
  return <Link className="bmw-nav-brand" href="/dashboard" aria-label="BringMyWeb home" onClick={onClick}>
    <span className="bmw-nav-mark" aria-hidden="true">B</span><span>BringMyWeb</span>
  </Link>;
}

export function WorkspaceNavigation({ active, accountLabel = "Your account" }: { active: WorkspaceDestination; accountLabel?: string }) {
  const pathname = usePathname();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [isMobile, setIsMobile] = useState(false);
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  const menuOpen = openedFor !== null && openedFor === (pathname ?? "");
  const closeMenu = useCallback(() => {
    const dialog = dialogRef.current;
    if (dialog?.open) dialog.close();
    setOpenedFor(null);
  }, []);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 900px)");
    const syncViewport = () => {
      setIsMobile(media.matches);
      if (!media.matches) {
        const dialog = dialogRef.current;
        if (dialog?.open) dialog.close();
        setOpenedFor(null);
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
    if (!menuOpen && dialog.open) dialog.close();
  }, [isMobile, menuOpen]);
  useEffect(() => {
    if (!isMobile || !menuOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, [isMobile, menuOpen]);

  const navigation = <aside className="bmw-nav-panel" aria-label="Account navigation">
    <div className="bmw-nav-heading">
      <Brand onClick={isMobile ? closeMenu : undefined} />
      {isMobile && <button className="bmw-nav-icon-button" type="button" aria-label="Close navigation menu" onClick={closeMenu}>
        <X size={20} aria-hidden="true" />
      </button>}
    </div>
    <nav className="bmw-nav-links" aria-label="Main">
      {destinations.map((item, index) => <div className={index === 2 ? "bmw-nav-section-start" : undefined} key={item.id}>
        {index === 0 && <div className="bmw-nav-section-label">Workspace</div>}
        {index === 2 && <div className="bmw-nav-section-label">Manage</div>}
        <Link className="bmw-nav-link" href={item.href}
          aria-current={active === item.id ? "page" : undefined} onClick={isMobile ? closeMenu : undefined}>
          <item.icon size={20} strokeWidth={1.8} aria-hidden="true" />
          <span>{item.label}</span>
        </Link>
      </div>)}
    </nav>
    <div className="bmw-nav-footer">
      <ThemeControl />
      <div className="bmw-nav-account">
        <span className="bmw-nav-avatar" aria-hidden="true">{accountLabel.trim().charAt(0).toUpperCase() || "A"}</span>
        <span className="bmw-nav-account-label" title={accountLabel}>{accountLabel}</span>
      </div>
      <SignOutButton />
    </div>
  </aside>;

  return <div className="workspace-navigation">
    <header className="bmw-nav-mobile-header">
      <button className="bmw-nav-icon-button" type="button" aria-label="Open navigation menu" aria-controls="workspace-navigation-dialog"
        aria-expanded={menuOpen} onClick={() => { setIsMobile(true); setOpenedFor(pathname ?? ""); }}>
        <Menu size={22} aria-hidden="true" />
      </button>
      <Brand />
      <span className="bmw-nav-current">{destinations.find((item) => item.id === active)?.label}</span>
    </header>
    {isMobile ? <dialog id="workspace-navigation-dialog" ref={dialogRef} className="bmw-nav-drawer"
      aria-label="Workspace navigation"
      onCancel={(event) => { event.preventDefault(); closeMenu(); }}
      onClick={(event) => { if (event.target === dialogRef.current) closeMenu(); }}
      onClose={() => { if (!dialogRef.current?.open) setOpenedFor(null); }}>
      {navigation}
    </dialog> : <div className="bmw-nav-desktop">{navigation}</div>}
  </div>;
}
