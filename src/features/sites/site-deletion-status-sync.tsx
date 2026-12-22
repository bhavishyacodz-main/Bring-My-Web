"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

/**
 * Revalidate server-rendered deletion state when a tab regains focus and periodically
 * while it remains open. Database/RPC guards remain authoritative for all writes.
 */
export function SiteDeletionStatusSync() {
  const router = useRouter();
  const lastRefresh = useRef(0);

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "hidden") return;
      const now = Date.now();
      if (now - lastRefresh.current < 5_000) return;
      lastRefresh.current = now;
      router.refresh();
    };
    const timer = window.setInterval(refresh, 30_000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router]);

  return null;
}
