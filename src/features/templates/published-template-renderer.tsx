"use client";

import Storefront from "../rentals/storefront";
import BioStudioTemplate from "./packages/bio-studio/v1/Template.jsx";
import SkillBridgeEducationTemplate from "./packages/skillbridge-education/v1/Template.jsx";
import type { SiteDocument } from "./template-types";

const unavailableFormSubmission = async () => {
  throw new Error("Form submissions are not configured for this published website.");
};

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
      return <BioStudioTemplate document={document} assetUrls={assetUrls} preview={false} previewContextDocument={document} />;
    case "tpl_skillbridge_education_v1":
      return (
        <SkillBridgeEducationTemplate
          document={document}
          assetUrls={assetUrls}
          preview={false}
          onSubmitEnquiry={unavailableFormSubmission}
          onSubmitUnifiedForm={unavailableFormSubmission}
          onCustomerTest={() => undefined}
        />
      );
    default:
      return null;
  }
}
