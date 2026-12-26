"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

function readSavedTheme(): string | null {
  try {
    const fallback = window.sessionStorage.getItem("bmw-theme-fallback");
    if (fallback === "dark" || fallback === "light") return fallback;
  } catch { /* Continue with persistent storage. */ }
  try {
    const value = window.localStorage.getItem("bmw-theme");
    return value === "dark" || value === "light" ? value : null;
  } catch {
    return null;
  }
}

function applyPlatformTheme(saved: string | null, systemDark: boolean) {
  const theme = saved ?? (systemDark ? "dark" : "light");
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#0b1020" : "#f8fafc");
  window.dispatchEvent(new Event("bmw-theme-change"));
}

export function ThemeInitializer() {
  const pathname = usePathname();
  const [navigationActive, setNavigationActive] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const sync = () => {
      if (window.location.pathname.startsWith("/s/") || window.location.pathname.startsWith("/gym/")) {
        delete document.documentElement.dataset.theme;
        document.querySelector('meta[name="theme-color"]')?.setAttribute("content", "#ffffff");
        window.dispatchEvent(new Event("bmw-theme-change"));
        return;
      }
      applyPlatformTheme(readSavedTheme(), media.matches);
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key !== "bmw-theme" && event.key !== null) return;
      // A cross-tab persistent preference is authoritative over this tab's temporary fallback.
      try { window.sessionStorage.removeItem("bmw-theme-fallback"); } catch { /* Optional fallback only. */ }
      sync();
    };
    const onSystemChange = () => {
      if (!readSavedTheme()) sync();
    };
    sync();
    window.addEventListener("storage", onStorage);
    media.addEventListener("change", onSystemChange);
    return () => {
      window.removeEventListener("storage", onStorage);
      media.removeEventListener("change", onSystemChange);
    };
  }, [pathname]);

  useEffect(() => {
    const handleNavigation = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest("a[href]");
      if (!(anchor instanceof HTMLAnchorElement) || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      try {
        const destination = new URL(anchor.href, window.location.href);
        if (destination.origin === window.location.origin && destination.pathname !== window.location.pathname) setNavigationActive(true);
      } catch {
        // Ignore malformed or browser-managed links.
      }
    };
    document.addEventListener("click", handleNavigation, true);
    return () => document.removeEventListener("click", handleNavigation, true);
  }, []);

  useEffect(() => {
    setNavigationActive(false);
  }, [pathname]);

  return <div className="bmw-navigation-progress" data-active={navigationActive ? "true" : "false"} aria-hidden="true" />;
}
