"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

export function ThemeToggleButton({ className = "bmw-global-theme-toggle", iconOnly = false }: { className?: string; iconOnly?: boolean }) {
  const [theme, setTheme] = useState<"light" | "dark" | null>(null);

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
      aria-label={iconOnly ? (theme === "dark" ? "Switch to light mode" : "Switch to dark mode") : theme === "dark" ? "Switch editor appearance to light mode" : "Switch editor appearance to dark mode"}
      aria-pressed={theme === "dark"}
      disabled={theme === null}>
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        {theme !== "dark" ? <path d="M20.5 15.2A8.5 8.5 0 0 1 8.8 3.5 8.5 8.5 0 1 0 20.5 15.2Z" /> : <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" /></>}
      </svg>
      {iconOnly ? null : theme === null ? "Editor appearance: Loading…" : theme === "light" ? "Editor appearance: Light" : "Editor appearance: Dark"}
    </button>
  );
}

type ThemePreference = "system" | "light" | "dark";

function readThemePreference(): ThemePreference {
  try {
    const fallback = window.sessionStorage.getItem("bmw-theme-fallback");
    if (fallback === "dark" || fallback === "light" || fallback === "system") return fallback;
  } catch { /* Continue with persistent storage. */ }
  try {
    const value = window.localStorage.getItem("bmw-theme");
    return value === "dark" || value === "light" || value === "system" ? value : "system";
  } catch {
    return "system";
  }
}

function applyThemePreference(preference: ThemePreference) {
  const systemDark = window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
  const resolved = preference === "system" ? (systemDark ? "dark" : "light") : preference;
  document.documentElement.dataset.theme = resolved;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", resolved === "dark" ? "#0b1020" : "#f8fafc");
  window.dispatchEvent(new Event("bmw-theme-change"));
}

export function ThemeControl() {
  const pathname = usePathname() ?? "";
  const [preference, setPreference] = useState<ThemePreference | null>(null);

  useEffect(() => {
    const syncPreference = () => setPreference(readThemePreference());
    syncPreference();
    window.addEventListener("bmw-theme-change", syncPreference);
    window.addEventListener("storage", syncPreference);
    return () => {
      window.removeEventListener("bmw-theme-change", syncPreference);
      window.removeEventListener("storage", syncPreference);
    };
  }, []);

  const changePreference = (value: string) => {
    if (value !== "system" && value !== "light" && value !== "dark") return;
    const next = value as ThemePreference;
    try {
      window.localStorage.setItem("bmw-theme", next);
      try { window.sessionStorage.removeItem("bmw-theme-fallback"); } catch { /* Optional fallback only. */ }
    } catch {
      try { window.sessionStorage.setItem("bmw-theme-fallback", next); } catch { /* The current document still changes theme. */ }
    }
    setPreference(next);
    applyThemePreference(next);
  };

  const isPublicSite = pathname.startsWith("/s/") || pathname.startsWith("/gym/");
  const isCreativeStudio = /^\/dashboard\/sites\/[^/]+\/edit(?:\/|$)/.test(pathname);
  if (isPublicSite || isCreativeStudio) return null;

  return (
    <label className="workspace-appearance-control">
      <span>Appearance</span>
      <select aria-label="Appearance" value={preference ?? "system"} disabled={preference === null}
        onChange={(event) => changePreference(event.target.value)}>
        <option value="system">System</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </label>
  );
}
