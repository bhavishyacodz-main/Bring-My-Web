"use client";

import { useEffect, useState } from "react";

function resolveTheme(value: string | null): "light" | "dark" {
  if (value === "light" || value === "dark") return value;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function ThemeControl() {
  const [theme, setTheme] = useState<"light" | "dark">("light");

  useEffect(() => {
    const syncTheme = () => {
      const current = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
      setTheme(current);
    };
    const syncExternalPreference = (event: StorageEvent) => {
      if (event.key !== "bmw-theme" && event.key !== null) return;
      const next = resolveTheme(event.newValue);
      document.documentElement.dataset.theme = next;
      setTheme(next);
      window.dispatchEvent(new Event("bmw-theme-change"));
    };
    syncTheme();
    window.addEventListener("bmw-theme-change", syncTheme);
    window.addEventListener("storage", syncExternalPreference);
    return () => {
      window.removeEventListener("bmw-theme-change", syncTheme);
      window.removeEventListener("storage", syncExternalPreference);
    };
  }, []);

  function toggleTheme() {
    const current = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
    const next = current === "light" ? "dark" : "light";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try { window.localStorage.setItem("bmw-theme", next); } catch { /* The current tab still changes theme. */ }
    window.dispatchEvent(new Event("bmw-theme-change"));
  }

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
