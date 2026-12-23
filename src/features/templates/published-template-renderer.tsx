"use client";

import dynamic from "next/dynamic";

const Storefront = dynamic(() => import("../rentals/storefront"), { ssr: true });
// Keep each published template in its own client chunk. A visitor should
// download only the implementation selected by the published snapshot.
const BioStudioTemplate = dynamic(() => import("./packages/bio-studio/v1/Template.jsx"), { ssr: true });
const GymMembershipTemplate = dynamic(() => import("./packages/gym-membership-manager/v1/Template.jsx"), { ssr: true });
const SkillBridgeEducationTemplate = dynamic(() => import("./packages/skillbridge-education/v1/Template.jsx"), { ssr: true });
import type { SiteDocument } from "./template-types";
import { toPublicEnquiryPayload } from "./public-enquiry-payload";

async function submitPublishedEnquiry(siteId: string | undefined, payload: Record<string, unknown>) {
  if (!siteId) throw new Error("This published website is unavailable.");
  const response = await fetch("/api/public/sites/" + encodeURIComponent(siteId) + "/enquiries", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(toPublicEnquiryPayload(payload)),
  });
  const result = await response.json() as { error?: string };
  if (!response.ok) throw new Error(result.error ?? "Your enquiry could not be sent. Please try again.");
}

export default function PublishedTemplateRenderer({
  siteId,
  templateId,
  document,
  assetUrls,
  membershipPlans = [],
  membershipPlansStatus = "loaded",
}: {
  siteId?: string;
  templateId: string;
  document: SiteDocument;
  assetUrls: Record<string, string>;
  membershipPlans?: Array<{ id: string; name: string; duration_months: number; price_inr: number }>;
  membershipPlansStatus?: "loaded" | "unavailable";
}) {
  switch (templateId) {
    case "tpl_rentanything_auto_v1":
      return siteId ? <Storefront key={siteId} site={siteId} document={document} /> : null;
    case "tpl_biostudio_v1":
      return <BioStudioTemplate document={document} assetUrls={assetUrls} preview={false} previewContextDocument={document} onSubmitEnquiry={(payload: Record<string, unknown>) => submitPublishedEnquiry(siteId, payload)} />;
    case "tpl_gym_membership_manager_v1":
      return siteId ? <GymMembershipTemplate siteId={siteId} document={document} assetUrls={assetUrls} membershipPlans={membershipPlans} membershipPlansStatus={membershipPlansStatus} preview={false} onSubmitEnquiry={(payload: Record<string, unknown>) => submitPublishedEnquiry(siteId, payload)} /> : null;
    case "tpl_skillbridge_education_v1":
      return (
        <SkillBridgeEducationTemplate
          document={document}
          assetUrls={assetUrls}
          preview={false}
          onSubmitEnquiry={(payload: Record<string, unknown>) => submitPublishedEnquiry(siteId, payload)}
          onSubmitUnifiedForm={(payload: Record<string, unknown>) => submitPublishedEnquiry(siteId, payload)}
          onCustomerTest={() => undefined}
        />
      );
    default:
      return <main className="published-template-unavailable" role="status"><h1>This website template is unavailable</h1><p>Please contact the website owner for assistance.</p></main>;
  }
}
