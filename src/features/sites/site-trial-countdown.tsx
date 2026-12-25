"use client";

import { useEffect, useRef, useState } from "react";

function formatExpiry(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata", hourCycle: "h12" })
        .formatToParts(date)
        .map(part => part.type === "dayPeriod" ? part.value.toUpperCase() : part.value)
        .join("");
}

export function SiteTrialCountdown({ startedAt, expiresAt, serverNow, onExpire }: { startedAt: string; expiresAt: string; serverNow?: string; onExpire?: () => void }) {
  const [now, setNow] = useState(() => {
    const timestamp = serverNow ? Date.parse(serverNow) : Number.NaN;
    return Number.isFinite(timestamp) ? timestamp : Date.now();
  });
  useEffect(() => {
    const serverStart = serverNow ? Date.parse(serverNow) : Number.NaN;
    const trustedStart = Number.isFinite(serverStart) ? serverStart : Date.now();
    const clientStart = Date.now();
    const timer = window.setInterval(() => setNow(trustedStart + Date.now() - clientStart), 1_000);
    return () => window.clearInterval(timer);
  }, [serverNow]);
  const start = Date.parse(startedAt);
  const end = Date.parse(expiresAt);
  const notifiedExpiry = useRef<number | null>(null);
  useEffect(() => {
    if (now > 0 && Number.isFinite(end) && now >= end && notifiedExpiry.current !== end) {
      notifiedExpiry.current = end;
      onExpire?.();
    }
  }, [now, end, onExpire]);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
  const remaining = Math.max(0, end - now);
  const progress = Math.max(0, Math.min(100, ((now - start) / (end - start)) * 100));
  const hours = Math.floor(remaining / 3_600_000);
  const minutes = Math.floor((remaining % 3_600_000) / 60_000);
  const seconds = Math.floor((remaining % 60_000) / 1000);
  if (remaining <= 0) {
    return <section className="site-trial-countdown site-trial-countdown--expired" aria-live="polite">
      <strong>Trial expired</strong>
      <p>Expired {formatExpiry(expiresAt)}. Your website and data are safe. Editing remains free; purchase a plan to publish again.</p>
    </section>;
  }
  return <section className="site-trial-countdown" aria-label="Free publishing trial status">
    <div><strong>Trial active</strong><span>{hours}h {minutes}m {seconds}s remaining</span></div>
    <progress max={100} value={progress} aria-label="Trial time elapsed" />
    <p>Exact expiry: {formatExpiry(expiresAt)}. Republishing will not extend your trial.</p>
  </section>;
}
