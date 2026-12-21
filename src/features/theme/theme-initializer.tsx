"use client";

import { useEffect } from "react";

function readSavedTheme(): string | null {
  try {
    return window.localStorage.getItem("bmw-theme");
  } catch {
    return null;
  }
}

export function ThemeInitializer() {
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const applyTheme = (saved: string | null) => {
      const theme = saved === "dark" || saved === "light" ? saved : media.matches ? "dark" : "light";
      document.documentElement.dataset.theme = theme;
      window.dispatchEvent(new Event("bmw-theme-change"));
    };
    applyTheme(readSavedTheme());
    const onStorage = (event: StorageEvent) => {
      if (event.key === "bmw-theme" || event.key === null) applyTheme(event.newValue);
    };
    const onSystemChange = () => {
      if (!readSavedTheme()) applyTheme(null);
    };
    window.addEventListener("storage", onStorage);
    media.addEventListener("change", onSystemChange);
    return () => {
      window.removeEventListener("storage", onStorage);
      media.removeEventListener("change", onSystemChange);
    };
  }, []);

  return null;
}
