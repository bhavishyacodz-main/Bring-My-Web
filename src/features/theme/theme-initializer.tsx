"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

function readSavedTheme(): string | null {
  try {
    const value = window.localStorage.getItem("bmw-theme");
    if (value === "dark" || value === "light") return value;
    try {
      const fallback = window.sessionStorage.getItem("bmw-theme-fallback");
      return fallback === "dark" || fallback === "light" ? fallback : null;
    } catch { return null; }
  } catch {
    try {
      const fallback = window.sessionStorage.getItem("bmw-theme-fallback");
      return fallback === "dark" || fallback === "light" ? fallback : null;
    } catch {
      return null;
    }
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

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const sync = () => {
      if (window.location.pathname.startsWith("/s/")) {
        delete document.documentElement.dataset.theme;
        document.querySelector('meta[name="theme-color"]')?.setAttribute("content", "#ffffff");
        window.dispatchEvent(new Event("bmw-theme-change"));
        return;
      }
      applyPlatformTheme(readSavedTheme(), media.matches);
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key !== "bmw-theme" && event.key !== null) return;
      if (event.key === null || event.newValue === null) {
        try { window.sessionStorage.removeItem("bmw-theme-fallback"); } catch { /* Optional fallback only. */ }
      }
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

  return null;
}
