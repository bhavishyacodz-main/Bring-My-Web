"use client";

import BioStudioTemplate from "./packages/bio-studio/v1/Template.jsx";
import SkillBridgeEducationTemplate from "./packages/skillbridge-education/v1/Template.jsx";
import type { SiteDocument } from "./template-types";

export interface TemplatePreviewRendererProps {
  templateId: string;
  document: SiteDocument;
  assetUrls?: Record<string, string>;
}

export default function TemplatePreviewRenderer({ templateId, document, assetUrls = {} }: TemplatePreviewRendererProps) {
  switch (templateId) {
    case "tpl_biostudio_v1":
    case "bio-studio":
      return <BioStudioTemplate document={document} assetUrls={assetUrls} preview />;
    case "tpl_skillbridge_education_v1":
    case "skillbridge-education":
      return <SkillBridgeEducationTemplate document={document} assetUrls={assetUrls} preview />;
    default:
      return null;
  }
}
