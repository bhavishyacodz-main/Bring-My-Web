export type SiteRecord = {
  id: string;
  public_id: string;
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
  name: string;
  slug: string;
  templateId: string;
  status: string;
  updatedAt: string;
  publishingExpiresAt?: string;
  publishingDaysRemaining?: number;
  publishingEntitlementSource?: string;
  trialStartedAt?: string;
  trialExpiresAt?: string;
  trialUsed?: boolean;
  trialStatusAvailable?: boolean;
  firstPublicationSource?: string;
  serverNow?: string;
  deletion?: { requestedAt: string; graceUntil: string };
};

export function toSiteSummary(record: SiteRecord): SiteSummary {
  return {
    id: record.id,
    publicId: record.public_id,
    name: record.name,
    slug: record.slug,
    templateId: record.template_id,
    status: record.published_version !== null && record.published_version !== undefined ? "published" : record.status,
    updatedAt: record.updated_at,
  };
}
