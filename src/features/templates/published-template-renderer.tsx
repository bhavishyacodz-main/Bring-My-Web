"use client";

import BioStudioTemplate from "./packages/bio-studio/v1/Template.jsx";
import SkillBridgeEducationTemplate from "./packages/skillbridge-education/v1/Template.jsx";
import type { SiteDocument } from "./template-types";

const unavailableFormSubmission = async () => {
  throw new Error("Form submissions are not configured for this published website.");
};

export default function PublishedTemplateRenderer({
  templateId,
  document,
  assetUrls,
}: {
  templateId: string;
  document: SiteDocument;
  assetUrls: Record<string, string>;
}) {
  switch (templateId) {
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
