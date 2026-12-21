"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

export function ThemeControl() {
  const pathname = usePathname();
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const isPublicSite = pathname.startsWith("/s/");

  useEffect(() => {
    const syncTheme = () => {
      setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
    };
    syncTheme();
    window.addEventListener("bmw-theme-change", syncTheme);
    return () => window.removeEventListener("bmw-theme-change", syncTheme);
  }, [pathname]);

  function toggleTheme() {
    const current = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
    const next = current === "light" ? "dark" : "light";
    try { window.localStorage.setItem("bmw-theme", next); } catch { /* This tab still changes theme. */ }
    document.documentElement.dataset.theme = next;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", next === "dark" ? "#0b1020" : "#f8fafc");
    window.dispatchEvent(new Event("bmw-theme-change"));
  }

  if (isPublicSite) return null;
  return (
    <button
      className="bmw-global-theme-toggle"
      type="button"
      onClick={toggleTheme}
      aria-label={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
      aria-pressed={theme === "dark"}
    >
      <span aria-hidden="true">{theme === "light" ? "☾" : "☀"}</span>
      {theme === "light" ? "Dark mode" : "Light mode"}
    </button>
  );
}
