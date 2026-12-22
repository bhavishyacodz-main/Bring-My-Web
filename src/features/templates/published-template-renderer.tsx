"use client";

import Storefront from "../rentals/storefront";
import BioStudioTemplate from "./packages/bio-studio/v1/Template.jsx";
import SkillBridgeEducationTemplate from "./packages/skillbridge-education/v1/Template.jsx";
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
}: {
  siteId?: string;
  templateId: string;
  document: SiteDocument;
  assetUrls: Record<string, string>;
}) {
  switch (templateId) {
    case "tpl_rentanything_auto_v1":
      return siteId ? <Storefront key={siteId} site={siteId} document={document} /> : null;
    case "tpl_biostudio_v1":
      return <BioStudioTemplate document={document} assetUrls={assetUrls} preview={false} previewContextDocument={document} onSubmitEnquiry={(payload: Record<string, unknown>) => submitPublishedEnquiry(siteId, payload)} />;
    case "tpl_gym_membership_manager_v1": {
      if (!siteId) return null;
      const joinUrl = "/gym/" + encodeURIComponent(siteId) + "/join";
      const gymDocument: SiteDocument = {
        ...document,
        sections: document.sections.map((section) => {
          if (section.type === "header") return { ...section, props: { ...section.props, ctaLabel: "Join now", ctaHref: joinUrl, showCta: true } };
          if (section.type === "hero") return { ...section, props: { ...section.props, primaryCtaLabel: "Join now", primaryCtaHref: joinUrl } };
          return section;
        }),
      };
      return <BioStudioTemplate document={gymDocument} assetUrls={assetUrls} preview={false} previewContextDocument={gymDocument} onSubmitEnquiry={(payload: Record<string, unknown>) => submitPublishedEnquiry(siteId, payload)} />;
    }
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
