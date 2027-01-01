// Fixed IST arithmetic and fixed English labels avoid server/browser ICU differences.
export function formatIndiaDateTime(value: string): string {
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return "Date unavailable";
  const date = new Date(time + 330 * 60_000);
  const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  const hours = date.getUTCHours();
  return date.getUTCDate() + " " + months[date.getUTCMonth()] + " " + date.getUTCFullYear() + ", " +
    (hours % 12 || 12) + ":" + String(date.getUTCMinutes()).padStart(2,"0") + (hours < 12 ? " AM" : " PM") + " IST";
}
