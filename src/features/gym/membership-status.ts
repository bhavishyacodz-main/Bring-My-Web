export type MembershipStatusRecord = {
  id: string;
  member_id: string;
  plan_id: string;
  payment_id: string;
  starts_on: string;
  expires_on: string;
  created_at: string;
};

export function getIndiaTodayDateKey(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const year = parts.find((part) => part.type === "year")?.value ?? "1970";
  const month = parts.find((part) => part.type === "month")?.value ?? "01";
  const day = parts.find((part) => part.type === "day")?.value ?? "01";
  return year + "-" + month + "-" + day;
}

function membershipRank(item: MembershipStatusRecord, today: string): number {
  if (item.starts_on > today) return 1;
  return item.expires_on >= today ? 0 : 2;
}

/** Match the database's active > upcoming > expired membership selection. */
export function getEffectiveMembershipByMember(
  memberships: MembershipStatusRecord[],
  today: string,
): Map<string, MembershipStatusRecord> {
  const selected = new Map<string, MembershipStatusRecord>();
  for (const item of memberships) {
    const previous = selected.get(item.member_id);
    if (!previous) {
      selected.set(item.member_id, item);
      continue;
    }

    const rank = membershipRank(item, today);
    const previousRank = membershipRank(previous, today);
    const betterRank = rank < previousRank;
    const sameRankBetterDate = rank === previousRank && (
      rank === 1
        ? item.starts_on < previous.starts_on ||
          (item.starts_on === previous.starts_on && item.expires_on > previous.expires_on)
        : item.expires_on > previous.expires_on
    );
    const sameDateNewer = rank === previousRank &&
      (rank === 1
        ? item.starts_on === previous.starts_on && item.expires_on === previous.expires_on
        : item.expires_on === previous.expires_on) &&
      item.created_at > previous.created_at;

    if (betterRank || sameRankBetterDate || sameDateNewer) {
      selected.set(item.member_id, item);
    }
  }
  return selected;
}
