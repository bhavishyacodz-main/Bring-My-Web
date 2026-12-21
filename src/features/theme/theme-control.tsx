"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

export function ThemeControl() {
  const pathname = usePathname();
  const [theme, setTheme] = useState<"light" | "dark" | null>(null);
  const isPublicSite = pathname.startsWith("/s/");

  useEffect(() => {
    const syncTheme = () => {
      setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
    };
    const syncStoredTheme = (event: StorageEvent) => {
      if (event.key !== "bmw-theme" && event.key !== null) return;
      const next = event.newValue === "dark" ? "dark" : "light";
      document.documentElement.dataset.theme = next;
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", next === "dark" ? "#0b1020" : "#f8fafc");
      setTheme(next);
    };
    syncTheme();
    window.addEventListener("bmw-theme-change", syncTheme);
    window.addEventListener("storage", syncStoredTheme);
    return () => {
      window.removeEventListener("bmw-theme-change", syncTheme);
      window.removeEventListener("storage", syncStoredTheme);
    };
  }, [pathname]);

  function toggleTheme() {
    const current = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
    const next = current === "light" ? "dark" : "light";
    try { window.localStorage.setItem("bmw-theme", next); } catch { /* This tab still changes theme. */ }
    document.documentElement.dataset.theme = next;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", next === "dark" ? "#0b1020" : "#f8fafc");
    window.dispatchEvent(new Event("bmw-theme-change"));
  }

  if (isPublicSite || theme === null) return null;
  return (
    <button
      className="bmw-global-theme-toggle"
      type="button"
      onClick={toggleTheme}
      aria-label="Dark theme"
      aria-pressed={theme === "dark"}
    >
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        {theme === "light" ? <path d="M20.5 15.2A8.5 8.5 0 0 1 8.8 3.5 8.5 8.5 0 1 0 20.5 15.2Z" /> : <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" /></>}
      </svg>
      {theme === "light" ? "Dark mode" : "Light mode"}
    </button>
  );
}
