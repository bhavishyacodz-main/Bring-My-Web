const MINUTE_MS = 60_000;

export function formatRemainingDuration(milliseconds: number): string {
  if (!Number.isFinite(milliseconds)) return "remaining time unavailable";
  if (milliseconds <= 0) return "Access expired";
  const totalMinutes = Math.ceil(milliseconds / MINUTE_MS);
  if (totalMinutes >= 1_440) {
    const days = Math.ceil(totalMinutes / 1_440);
    return days + (days === 1 ? " day remaining" : " days remaining");
  }
  if (totalMinutes < 60) {
    return totalMinutes + (totalMinutes === 1 ? " minute remaining" : " minutes remaining");
  }
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes > 0 ? hours + "h " + minutes + "m remaining" : hours + "h remaining";
}

export function formatRemainingTime(expiresAt?: string | null, serverNow?: string | null): string {
  const expiry = expiresAt ? Date.parse(expiresAt) : Number.NaN;
  const now = serverNow ? Date.parse(serverNow) : Number.NaN;
  if (!Number.isFinite(expiry) || !Number.isFinite(now)) return "remaining time unavailable";
  return formatRemainingDuration(expiry - now);
}
