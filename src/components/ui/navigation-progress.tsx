"use client";

import { useEffect, useState } from "react";

export function NavigationProgress() {
  const [active, setActive] = useState(false);

  useEffect(() => {
    let timeout: number | undefined;
    const reset = () => {
      window.clearTimeout(timeout);
      setActive(false);
    };
    const handleClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest("a[href]");
      if (!(anchor instanceof HTMLAnchorElement) || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      if (!URL.canParse(anchor.href, window.location.href)) return;
      const destination = new URL(anchor.href, window.location.href);
      if (destination.origin !== window.location.origin || destination.pathname === window.location.pathname) return;
      setActive(true);
      window.clearTimeout(timeout);
      // A cancelled navigation never mounts the next pathname.
      timeout = window.setTimeout(reset, 12_000);
    };
    document.addEventListener("click", handleClick, true);
    window.addEventListener("pageshow", reset);
    return () => {
      window.clearTimeout(timeout);
      window.removeEventListener("pageshow", reset);
      document.removeEventListener("click", handleClick, true);
    };
  }, []);

  return <div className="bmw-navigation-progress" data-active={active ? "true" : "false"} aria-hidden="true" />;
}
