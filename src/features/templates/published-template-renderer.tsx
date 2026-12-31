"use client";
import { designFor } from "@/features/templates/instant/model";
import { InstantPage } from "./instant/page";
import { educationId, readAcademy } from "./classlink/model";
import { AcademyPage } from "./classlink/academy";

import { useRef } from "react";
import dynamic from "next/dynamic";

const Storefront = dynamic(() => import("../rentals/storefront"), { ssr: true });
// Keep each published template in its own client chunk. A visitor should
// download only the implementation selected by the published snapshot.
const BioStudioTemplate = dynamic(() => import("./packages/bio-studio/v1/Template.jsx"), { ssr: true });
const GymMembershipTemplate = dynamic(() => import("./packages/gym-membership-manager/v1/Template.jsx"), { ssr: true });
const SkillBridgeEducationTemplate = dynamic(() => import("./packages/skillbridge-education/v1/Template.jsx"), { ssr: true });
import type { SiteDocument } from "./template-types";
import { toPublicEnquiryPayload } from "./public-enquiry-payload";

function usePublishedEnquirySubmitter(siteId: string | undefined) {
  const submissionIds = useRef<Record<string,string>>(Object.create(null));
  const submissionInFlight = useRef(false);


  function getSubmissionId(storageKey: string) {
    if (submissionIds.current[storageKey]) return submissionIds.current[storageKey];
    let candidate = "";
    try {
      candidate = window.sessionStorage.getItem(storageKey) ?? "";
    } catch {
      // Continue with an in-memory id when browser storage is unavailable.
    }
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(candidate)) {
      candidate = crypto.randomUUID();
    }
    submissionIds.current[storageKey] = candidate;
    try { window.sessionStorage.setItem(storageKey, candidate); } catch {
      // The in-memory key still makes retries safe while this page stays open.
    }
    return candidate;
  }

  return async (payload: Record<string, unknown>) => {
    if (!siteId) throw new Error("This published website is unavailable.");
    if (submissionInFlight.current) {
      throw new Error("Another enquiry is being submitted. Please wait before sending another.");
    }
    submissionInFlight.current = true;
    try {
      const formId = typeof payload.formId==="string" && /^[a-z][a-z0-9-]{0,39}$/.test(payload.formId) ? payload.formId : "";
      const storageKey = "bmw:pending-enquiry:" + siteId + (formId ? ":"+formId : "");
      const currentSubmissionId = getSubmissionId(storageKey);
      const response = await fetch("/api/public/sites/" + encodeURIComponent(siteId) + "/enquiries", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...toPublicEnquiryPayload(payload), submissionId: currentSubmissionId }),
        signal: AbortSignal.timeout(15000),
      });
      let result: { ok?: boolean; error?: string };
      try { result = await response.json() as { ok?: boolean; error?: string }; }
      catch { throw new Error("The enquiry service returned an invalid response. Please retry."); }
      if (!response.ok || result?.ok !== true) throw new Error(result?.error ?? "Your enquiry could not be sent. Please try again.");
      const nextSubmissionId = crypto.randomUUID();
      submissionIds.current[storageKey] = nextSubmissionId;
      try { window.sessionStorage.setItem(storageKey, nextSubmissionId); } catch {
        // The in-memory key remains available for the next submission.
      }
    } finally {
      submissionInFlight.current = false;
    }
  };
}

export default function PublishedTemplateRenderer({
  siteId,
  templateId,
  document,
  assetUrls,
  page="home",
  publicBase,
  membershipPlans = [],
  membershipPlansStatus = "loaded",
}: {
  siteId?: string;
  page?:string;
  publicBase?:string;
  templateId: string;
  document: SiteDocument;
  assetUrls: Record<string, string>;
  membershipPlans?: Array<{ id: string; name: string; duration_months: number; price_inr: number }>;
  membershipPlansStatus?: "loaded" | "unavailable";
}) {
  const submitEnquiry = usePublishedEnquirySubmitter(siteId);
  const design=designFor(templateId);
  if(design) return <InstantPage design={design} doc={document} assets={assetUrls} send={submitEnquiry} page={page} publicBase={publicBase}/>;
  const academy = templateId === educationId && readAcademy(document);
  if (academy) {
    const imageId = document.sections.find(section => section.type === "hero")?.props.heroImageAssetId;
    return <AcademyPage data={academy} image={typeof imageId === "string" && imageId ? assetUrls?.[imageId] : undefined} send={submitEnquiry}/>;
  }
  switch (templateId) {
    case "tpl_rentanything_auto_v1":
      return siteId ? <Storefront key={siteId} site={siteId} document={document} /> : null;
    case "tpl_biostudio_v1":
      return <BioStudioTemplate document={document} assetUrls={assetUrls} preview={false} previewContextDocument={document} onSubmitEnquiry={submitEnquiry} />;
    case "tpl_gym_membership_manager_v1":
      return siteId ? <GymMembershipTemplate siteId={siteId} document={document} assetUrls={assetUrls} membershipPlans={membershipPlans} membershipPlansStatus={membershipPlansStatus} preview={false} onSubmitEnquiry={submitEnquiry} /> : null;
    case "tpl_skillbridge_education_v1":
      return (
        <SkillBridgeEducationTemplate
          document={document}
          assetUrls={assetUrls}
          preview={false}
          onSubmitEnquiry={submitEnquiry}
          onSubmitUnifiedForm={submitEnquiry}
          onCustomerTest={() => undefined}
        />
      );
    default:
      return <main className="published-template-unavailable" role="status"><h1>This website template is unavailable</h1><p>Please contact the website owner for assistance.</p></main>;
  }
}
