"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

export function ThemeToggleButton({ className = "bmw-global-theme-toggle" }: { className?: string }) {
  const [theme, setTheme] = useState<"light" | "dark">(() => typeof document !== "undefined" && document.documentElement.dataset.theme === "dark" ? "dark" : "light");

  useEffect(() => {
    const syncTheme = () => {
      setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
    };
    syncTheme();
    window.addEventListener("bmw-theme-change", syncTheme);
    return () => window.removeEventListener("bmw-theme-change", syncTheme);
  }, []);

  function toggleTheme() {
    const current = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
    const next = current === "light" ? "dark" : "light";
    try {
      window.localStorage.setItem("bmw-theme", next);
      try { window.sessionStorage.removeItem("bmw-theme-fallback"); } catch { /* Optional fallback only. */ }
    } catch {
      try { window.sessionStorage.setItem("bmw-theme-fallback", next); } catch { /* The current document still changes theme. */ }
    }
    document.documentElement.dataset.theme = next;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", next === "dark" ? "#0b1020" : "#f8fafc");
    window.dispatchEvent(new Event("bmw-theme-change"));
  }

  return (
    <button className={className} type="button" onClick={toggleTheme}
      aria-label={theme === "dark" ? "Switch editor appearance to light mode" : "Switch editor appearance to dark mode"}
      aria-pressed={theme === "dark"}>
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        {theme === "light" ? <path d="M20.5 15.2A8.5 8.5 0 0 1 8.8 3.5 8.5 8.5 0 1 0 20.5 15.2Z" /> : <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" /></>}
      </svg>
      {theme === "light" ? "Editor appearance: Light" : "Editor appearance: Dark"}
    </button>
  );
}

export function ThemeControl() {
  const pathname = usePathname();
  const isPublicSite = pathname.startsWith("/s/") || pathname.startsWith("/gym/");
  const isCreativeStudio = /^\/dashboard\/sites\/[^/]+\/edit(?:\/|$)/.test(pathname);
  if (isPublicSite || isCreativeStudio) return null;
  return <ThemeToggleButton />;
}
