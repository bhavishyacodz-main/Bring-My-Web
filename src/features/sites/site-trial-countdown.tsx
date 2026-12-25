"use client";

import { useEffect, useRef, useState } from "react";

function formatExpiry(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
    hourCycle: "h12",
  }).formatToParts(date).map(part => part.type === "dayPeriod" ? part.value.toUpperCase() : part.value).join("") + " IST";
}

function formatRemaining(milliseconds: number) {
  const totalMinutes = Math.max(0, Math.ceil(milliseconds / 60_000));
  const days = Math.floor(totalMinutes / 1_440);
  const hours = Math.floor((totalMinutes % 1_440) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return days + "d " + hours + "h remaining";
  if (hours > 0) return hours + "h " + minutes + "m remaining";
  return minutes + "m remaining";
}

export function SiteTrialCountdown({
  startedAt,
  expiresAt,
  serverNow,
  onExpire,
  templateId,
}: {
  startedAt: string;
  expiresAt: string;
  serverNow?: string;
  onExpire?: () => void;
  templateId?: string;
}) {
  const start = Date.parse(startedAt);
  const end = Date.parse(expiresAt);
  const serverTimestamp = serverNow ? Date.parse(serverNow) : Number.NaN;
  const valid = Number.isFinite(start) && Number.isFinite(end) && end > start && Number.isFinite(serverTimestamp);
  const [now, setNow] = useState(() => Number.isFinite(serverTimestamp) ? serverTimestamp : 0);
  const onExpireRef = useRef(onExpire);
  const notifiedExpiry = useRef<number | null>(null);

  useEffect(() => {
    onExpireRef.current = onExpire;
  }, [onExpire]);

  useEffect(() => {
    if (!valid) return;
    const monotonicStart = performance.now();
    const trustedServerStart = serverTimestamp;

    const update = () => {
      const next = trustedServerStart + (performance.now() - monotonicStart);
      setNow(next);
      if (next >= end) {
        window.clearInterval(timer);
        if (notifiedExpiry.current !== end) {
          notifiedExpiry.current = end;
          onExpireRef.current?.();
        }
      }
    };
    const timer = window.setInterval(update, 60_000);
    update();
    return () => window.clearInterval(timer);
  }, [valid, serverTimestamp, end]);

  if (!valid) {
    return <section className="site-trial-countdown site-trial-countdown--unavailable" role="status">
      <strong>Trial status unavailable</strong>
      <p>We could not verify the trial dates. Refresh your websites to check the latest access status.</p>
    </section>;
  }

  const remaining = Math.max(0, end - now);
  const progress = Math.max(0, Math.min(100, (remaining / (end - start)) * 100));
  if (remaining <= 0) {
    return <section className="site-trial-countdown site-trial-countdown--expired" aria-live="polite">
      <strong>Trial expired</strong>
      <p>Expired {formatExpiry(expiresAt)}. Your website and data are safe. Editing remains free; renew publishing to make it public again.{templateId === "tpl_gym_membership_manager_v1" ? " Gym Manager subscription access is managed separately." : ""}</p>
    </section>;
  }

  return <section className="site-trial-countdown" aria-label="Free publishing trial status">
    <div><strong>Free publishing trial</strong><span>{formatRemaining(remaining)}</span></div>
    <progress max={100} value={progress} aria-label="Trial time remaining" />
    <p>{Math.round(progress)}% of trial time remaining · Expires {formatExpiry(expiresAt)}.</p>
  </section>;
}
