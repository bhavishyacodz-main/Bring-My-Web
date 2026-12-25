(() => {
  const root = document.documentElement;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (window.location.pathname.startsWith("/s/") || window.location.pathname.startsWith("/gym/")) {
    delete root.dataset.theme;
    meta?.setAttribute("content", "#ffffff");
    return;
  }

  let saved = null;
  try {
    const fallback = window.sessionStorage.getItem("bmw-theme-fallback");
    if (fallback === "dark" || fallback === "light") saved = fallback;
  } catch {
    // Continue with persistent storage when session storage is unavailable.
  }
  if (!saved) {
    try {
      const value = window.localStorage.getItem("bmw-theme");
      if (value === "dark" || value === "light") saved = value;
    } catch {
      // A blocked storage API falls back to the current system preference.
    }
  }

  let systemDark = false;
  try {
    systemDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  } catch {
    systemDark = false;
  }

  const theme = saved ?? (systemDark ? "dark" : "light");
  root.dataset.theme = theme;
  meta?.setAttribute("content", theme === "dark" ? "#0b1020" : "#f8fafc");
})();
