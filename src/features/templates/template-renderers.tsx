"use client";

import BioStudioTemplate from "./packages/bio-studio/v1/Template.jsx";
import SkillBridgeEducationTemplate from "./packages/skillbridge-education/v1/Template.jsx";
import type { SiteDocument } from "./template-types";
import { buildCatalogueSamplePreview } from "./sample-preview.js";

export interface TemplatePreviewRendererProps {
  templateId: string;
  document: SiteDocument;
  assetUrls?: Record<string, string>;
}

export default function TemplatePreviewRenderer({ templateId, document, assetUrls = {} }: TemplatePreviewRendererProps) {
  const packageId = templateId === "bio-studio" ? "tpl_biostudio_v1" : templateId === "skillbridge-education" ? "tpl_skillbridge_education_v1" : templateId;
  const sample = buildCatalogueSamplePreview(packageId, document, assetUrls, true);
  switch (templateId) {
    case "tpl_biostudio_v1":
    case "bio-studio":
      return <BioStudioTemplate document={sample.document} assetUrls={sample.assetUrls} preview onSubmitEnquiry={undefined} previewContextDocument={undefined} />;
    case "tpl_skillbridge_education_v1":
    case "skillbridge-education":
      return <SkillBridgeEducationTemplate document={sample.document} assetUrls={sample.assetUrls} preview onSubmitEnquiry={undefined} onSubmitUnifiedForm={undefined} onCustomerTest={undefined} />;
    default:
      return null;
  }
}
