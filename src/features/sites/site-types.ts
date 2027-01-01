export type AccountRecoveryMethod = "google" | "password" | "unsupported";

export type SiteRecord = {
  id: string;
  public_id: string;
  public_slug?: string | null;
  name: string;
  slug: string;
  template_id: string;
  status: string;
  updated_at: string;
  published_version?: number | null;
};

export type SiteSummary = {
  id: string;
  publicId: string;
  publicSlug?: string;
  name: string;
  slug: string;
  templateId: string;
  status: string;
  updatedAt: string;
  publishedVersion?: number | null;
  /** Start and end of the currently active entitlement segment. */
  currentPublishingStartsAt?: string;
  currentPublishingExpiresAt?: string;
  currentPublishingDaysRemaining?: number;
  /** Furthest known publishing entitlement expiry, including overrides and future plans. */
  publishingExpiresAt?: string;
  /** End of the entitlement coverage that is continuous from the server time. */
  continuousPublishingExpiresAt?: string;
  /** Furthest expiry in purchase history, not necessarily continuous current access. */
  latestPurchasedPublishingExpiresAt?: string;
  publishingDaysRemaining?: number;
  upcomingPublishingPlans?: Array<{
    startsAt: string;
    expiresAt: string;
    durationDays: number | null;
    amountInr: number | null;
  }>;
  publishingEntitlementSource?: string;
  /** Whether this website has ever had a paid publishing entitlement. */
  hasPaidEntitlement?: boolean;
  /** True only for a permanent account-level complimentary publishing override. */
  accountComplimentaryPermanent?: boolean;
  trialStartedAt?: string;
  trialExpiresAt?: string;
  trialUsed?: boolean;
  trialStatusAvailable?: boolean;
  firstPublicationSource?: string;
  serverNow?: string;
  deletion?: { requestedAt: string; graceUntil: string };
  unreadEnquiryCount?: number;
};

export function toSiteSummary(record: SiteRecord): SiteSummary {
  return {
    id: record.id,
    publicId: record.public_id,
    publicSlug: typeof record.public_slug === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(record.public_slug)
      ? record.public_slug
      : record.slug + "-" + record.public_id.replace(/^BMW-WEB-/i, "").slice(0, 8).toLowerCase(),
    name: record.name,
    slug: record.slug,
    templateId: record.template_id,
    status: record.published_version !== null && record.published_version !== undefined ? "published" : record.status,
    updatedAt: record.updated_at,
    publishedVersion: record.published_version ?? null,
  };
}
