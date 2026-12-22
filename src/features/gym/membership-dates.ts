const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseDate(value: string): Date {
  const match = DATE_PATTERN.exec(value);
  if (!match) throw new Error("Use a valid YYYY-MM-DD date.");
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (date.toISOString().slice(0, 10) !== value) throw new Error("Use a real calendar date.");
  return date;
}

function formatDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

export function addCalendarMonths(startDate: string, months: number): string {
  if (!Number.isInteger(months) || months < 1 || months > 36) throw new Error("Membership duration must be between 1 and 36 months.");
  const start = parseDate(startDate);
  const originalDay = start.getUTCDate();
  const targetMonth = start.getUTCMonth() + months;
  const targetYear = start.getUTCFullYear() + Math.floor(targetMonth / 12);
  const normalizedMonth = targetMonth % 12;
  const lastDay = new Date(Date.UTC(targetYear, normalizedMonth + 1, 0)).getUTCDate();
  return formatDate(new Date(Date.UTC(targetYear, normalizedMonth, Math.min(originalDay, lastDay))));
}

export function inclusiveMembershipExpiry(startDate: string, months: number): string {
  const exclusiveEnd = parseDate(addCalendarMonths(startDate, months));
  exclusiveEnd.setUTCDate(exclusiveEnd.getUTCDate() - 1);
  return formatDate(exclusiveEnd);
}

export function nextMembershipStart(today: string, currentExpiry: string | null): string {
  const current = parseDate(today);
  if (!currentExpiry) return formatDate(current);
  const expiry = parseDate(currentExpiry);
  return expiry.getTime() >= current.getTime()
    ? formatDate(new Date(expiry.getTime() + 86_400_000))
    : formatDate(current);
}
