"use client";
import { designFor } from "@/features/templates/instant/model";
import { InstantPage } from "./instant/page";
import { educationId, readAcademy } from "./classlink/model";
import { AcademyPage } from "./classlink/academy";

import type { JsonValue, SiteDocument } from "./template-types";
import dynamic from "next/dynamic";
import { buildCatalogueSamplePreview, buildSamplePreview } from "./sample-preview.js";

// Keep published launch templates server-renderable. RentAnything is unpublished,
// so load its preview in a separate SSR-enabled chunk only when that template is opened.
const RentalPreview = dynamic(() => import("./packages/rent-anything-auto/v1/Template"), { ssr: true });
import BioStudioTemplate from "./packages/bio-studio/v1/Template.jsx";
import GymMembershipTemplate from "./packages/gym-membership-manager/v1/Template.jsx";
import SkillBridgeEducationTemplate from "./packages/skillbridge-education/v1/Template.jsx";

export interface TemplatePreviewRendererProps {
  templateId: string;
  document: SiteDocument;
  assetUrls?: Record<string, string>;
  cataloguePreview?: boolean;
  includeSampleContent?: boolean;
  customerTest?: boolean;
  onCustomerTest?: () => void;
  preview?: boolean;
  membershipPlans?: Array<{ id: string; name: string; duration_months: number; price_inr: number }>;
  membershipPlansStatus?: "loading" | "loaded" | "unavailable";
}

type JsonRecord = Record<string, JsonValue>;

function record(value: JsonValue | undefined): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

function cssValue(value: JsonValue | undefined): string | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return String(value) + "px";
  if (typeof value !== "string" || value.length > 64 || !/^[0-9a-zA-Z.% ()-]+$/.test(value)) return undefined;
  const lower = value.toLowerCase();
  if (lower.includes("url(") || lower.includes("expression(")) return undefined;
  return value;
}

function applyLegacyEditorVisibility(document: SiteDocument): SiteDocument {
  const legacyEditorState = record(document.metadata.advancedEditor);
  const elements = record(legacyEditorState.elements);
  return {
    ...document,
    sections: document.sections.map((section) => {
      const state = record(elements[section.id]);
      return { ...section, enabled: section.enabled && state.visible !== false };
    })
  };
}

function legacyEditorLayoutCss(document: SiteDocument): string {
  const legacyEditorState = record(document.metadata.advancedEditor);
  const elements = record(legacyEditorState.elements);
  const rules: string[] = [];
  const viewportQueries = [
    { key: "desktop", query: "" },
    { key: "tablet", query: "@container (max-width: 900px) {" },
    { key: "mobile", query: "@container (max-width: 600px) {" }
  ] as const;
  for (const viewport of viewportQueries) {
    const scoped: string[] = [];
    for (const section of document.sections) {
      const state = record(elements[section.id]);
      const responsive = record(state.responsive);
      const style = record(responsive[viewport.key]);
      const declarations: string[] = [];
      for (const key of ["width", "minHeight", "padding", "gap"] as const) {
        const value = cssValue(style[key]);
        if (value !== undefined && value !== "") declarations.push((key === "minHeight" ? "min-height" : key) + ":" + value);
      }
      const columns = style.columns;
      if (columns !== undefined && columns !== "") {
        const count = Number(columns);
        if (Number.isInteger(count) && count >= 1 && count <= 4) declarations.push("display:grid", "grid-template-columns:repeat(" + count + ",minmax(0,1fr))");
      }
      if (typeof style.align === "string" && ["start", "center", "end", "stretch"].includes(style.align)) declarations.push("display:flex", "flex-direction:column", "align-items:" + (style.align === "start" ? "flex-start" : style.align === "end" ? "flex-end" : style.align));
      if (typeof style.justify === "string" && ["start", "center", "end", "space-between", "space-around"].includes(style.justify)) declarations.push("display:flex", "flex-direction:column", "justify-content:" + (style.justify === "start" ? "flex-start" : style.justify === "end" ? "flex-end" : style.justify));
      if (declarations.length) {
        if (!/^[A-Za-z0-9_-]+$/.test(section.id)) continue;
        scoped.push('[data-section-id="' + section.id + '"]{' + declarations.join(";") + "}");
      }
      const elementLayouts = viewport.key === "desktop" ? record(state.elementLayouts) : record(record(state.responsiveElementLayouts)[viewport.key]);
      for (const [path, layoutValue] of Object.entries(elementLayouts)) {
        if (!path.startsWith("props.") || !/^[A-Za-z0-9_.@-]+$/.test(path.slice(6))) continue;
        const layout = record(layoutValue);
        const elementDeclarations: string[] = [];
        const x = layout.x;
        const y = layout.y;
        if (typeof x === "number" || typeof y === "number") elementDeclarations.push("translate:" + String(typeof x === "number" ? x : 0) + "px " + String(typeof y === "number" ? y : 0) + "px");
        if (typeof layout.rotation === "number" && layout.rotation >= -180 && layout.rotation <= 180) elementDeclarations.push("rotate:" + layout.rotation + "deg");
        if (typeof layout.width === "number" && layout.width >= 40 && layout.width <= 2000) elementDeclarations.push("display:inline-block", "width:" + layout.width + "px");
        if (typeof layout.height === "number" && layout.height >= 24 && layout.height <= 2000) elementDeclarations.push("display:inline-block", "height:" + layout.height + "px");
        if (elementDeclarations.length && /^[A-Za-z0-9_-]+$/.test(section.id)) scoped.push('[data-section-id="' + section.id + '"] [data-av-path="' + path + '"]{' + elementDeclarations.join(";") + "}");
      }
    }
    if (scoped.length) rules.push(viewport.query ? viewport.query + scoped.join("") + "}" : scoped.join(""));
  }
  return rules.join(" ");
}

export default function TemplatePreviewRenderer({ templateId, document, assetUrls = {}, cataloguePreview = false, includeSampleContent = true, customerTest = false, onCustomerTest, preview = false, membershipPlans, membershipPlansStatus }: TemplatePreviewRendererProps) {
  const design=designFor(templateId);
  if(design) return <InstantPage design={design} doc={document} assets={assetUrls} />;
  const academy = templateId === educationId && readAcademy(document);
  if (academy) {
    const imageId = document.sections.find(section => section.type === "hero")?.props.heroImageAssetId;
    return <AcademyPage data={academy} image={typeof imageId === "string" && imageId ? assetUrls[imageId] ?? assetUrls["ast_"+imageId] : undefined} />;
  }
  if (templateId === "tpl_rentanything_auto_v1" || templateId === "rent-anything-auto") {
    return <RentalPreview document={document} preview={preview || cataloguePreview} />;
  }
  const packageId = templateId === "bio-studio" ? "tpl_biostudio_v1" : templateId === "skillbridge-education" ? "tpl_skillbridge_education_v1" : templateId === "gym-membership-manager" ? "tpl_gym_membership_manager_v1" : templateId;
  const effectiveDocument = applyLegacyEditorVisibility(document);
  const sample = cataloguePreview
    ? buildCatalogueSamplePreview(packageId, effectiveDocument, assetUrls, true)
    : buildSamplePreview(packageId, effectiveDocument, assetUrls, includeSampleContent);
  const legacyLayoutCss = legacyEditorLayoutCss(document);
  const styles = legacyLayoutCss ? <style>{legacyLayoutCss}</style> : null;
  switch (templateId) {
    case "tpl_biostudio_v1":
    case "bio-studio":
      return <>{styles}<BioStudioTemplate document={sample.document} assetUrls={sample.assetUrls} preview previewContextDocument={undefined} /></>;
    case "tpl_gym_membership_manager_v1":
    case "gym-membership-manager":
      return <>{styles}<GymMembershipTemplate document={sample.document} assetUrls={sample.assetUrls} preview membershipPlans={membershipPlans} membershipPlansStatus={membershipPlansStatus} /></>;
    case "tpl_skillbridge_education_v1":
    case "skillbridge-education":
      return <>{styles}<SkillBridgeEducationTemplate document={sample.document} assetUrls={sample.assetUrls} preview onSubmitEnquiry={undefined} onSubmitUnifiedForm={undefined} customerTest={customerTest} onCustomerTest={onCustomerTest} /></>;
    default:
      return null;
  }
}
