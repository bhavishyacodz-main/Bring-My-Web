// Fixed India Standard Time and numeric formatting; independent of browser ICU.
export function formatIndiaTimestamp(value: string) {
  const time = new Date(value).getTime();
  if (!Number.isFinite(time)) return "Date unavailable";
  const date = new Date(time + 330 * 60_000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(date.getUTCDate())}/${pad(date.getUTCMonth() + 1)}/${date.getUTCFullYear()}, ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())} IST`;
}
