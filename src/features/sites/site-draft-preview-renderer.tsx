"use client";

import { useEffect, useState } from "react";
import TemplatePreviewRenderer from "@/features/templates/template-renderers";
import type { SiteDocument } from "@/features/templates/template-types";

type GymPlan = { id: string; name: string; duration_months: number; price_inr: number };

function isGymPlan(value: unknown): value is GymPlan {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const plan = value as Record<string, unknown>;
  return typeof plan.id === "string" && typeof plan.name === "string" &&
    typeof plan.duration_months === "number" && Number.isInteger(plan.duration_months) && plan.duration_months > 0 &&
    typeof plan.price_inr === "number" && Number.isFinite(plan.price_inr) && plan.price_inr >= 0;
}

export function SiteDraftPreviewRenderer({
  siteId, templateId, document, assetUrls,
}: {
  siteId: string;
  templateId: string;
  document: SiteDocument;
  assetUrls: Record<string, string>;
}) {
  const isGym = templateId === "tpl_gym_membership_manager_v1";
  const [membershipPlans, setMembershipPlans] = useState<GymPlan[]>([]);
  const [membershipPlansStatus, setMembershipPlansStatus] = useState<"loading" | "loaded" | "unavailable">(isGym ? "loading" : "loaded");

  useEffect(() => {
    if (!isGym) return;
    let active = true;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 20_000);
    void (async () => {
      const plans: GymPlan[] = [];
      let offset = 0;
      while (true) {
        const response = await fetch(
          "/api/gym/" + encodeURIComponent(siteId) + "?collection=plans&offset=" + offset + "&limit=100",
          { cache: "no-store", signal: controller.signal },
        );
        const result = await response.json().catch(() => null) as { items?: unknown; hasMore?: unknown } | null;
        const rawItems = result?.items;
        if (!response.ok || !result || !Array.isArray(rawItems) || !rawItems.every(isGymPlan) || typeof result.hasMore !== "boolean") {
          throw new Error("Gym membership plans could not be loaded.");
        }
        const pagePlans = rawItems.filter(isGymPlan);
        plans.push(...pagePlans);
        if (result.hasMore !== true) break;
        if (pagePlans.length === 0 || plans.length > 2_000) throw new Error("Gym membership plan pagination is invalid.");
        offset += pagePlans.length;
      }
      if (active) {
        setMembershipPlans(plans);
        setMembershipPlansStatus("loaded");
      }
    })().catch(() => {
      if (active) setMembershipPlansStatus("unavailable");
    }).finally(() => window.clearTimeout(timeout));
    return () => {
      active = false;
      controller.abort();
      window.clearTimeout(timeout);
    };
  }, [isGym, siteId]);

  return (
    <TemplatePreviewRenderer
      templateId={templateId}
      document={document}
      assetUrls={assetUrls}
      includeSampleContent={false}
      preview
      membershipPlans={membershipPlans}
      membershipPlansStatus={membershipPlansStatus}
    />
  );
}
