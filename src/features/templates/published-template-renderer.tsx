"use client";

import RentalDesk from "../rentals/rental-desk";
import BioStudioTemplate from "./packages/bio-studio/v1/Template.jsx";
import SkillBridgeEducationTemplate from "./packages/skillbridge-education/v1/Template.jsx";
import type { SiteDocument } from "./template-types";

export default function PublishedTemplateRenderer({
  siteId, version, templateId,
  document,
  assetUrls,
}: {
  siteId: string; version: number; templateId: string;
  document: SiteDocument;
  assetUrls: Record<string, string>;
}) {
  switch (templateId) {
    case "tpl_rentanything_auto_v1":
      return <RentalDesk key={siteId} site={siteId} version={version} content={document} />;
    case "tpl_biostudio_v1":
      return <BioStudioTemplate previewContextDocument={undefined} document={document} assetUrls={assetUrls} preview={false} />;
    case "tpl_skillbridge_education_v1":
      return <SkillBridgeEducationTemplate onSubmitEnquiry={undefined} onSubmitUnifiedForm={undefined} onCustomerTest={undefined} document={document} assetUrls={assetUrls} preview={false} />;
    default:
      return null;
  }
}
