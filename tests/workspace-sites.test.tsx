import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  usePathname: () => "/",
}));
import { renderToStaticMarkup } from "react-dom/server";
import { WorkspaceSites } from "@/features/sites/workspace-sites";
import { WorkspaceNavigation } from "@/features/sites/workspace-navigation";
import type { SiteSummary } from "@/features/sites/site-types";

const sites: SiteSummary[] = [
  { id:"one", publicId:"BMW-WEB-00000000-0000-4000-8000-000000000001", name:"Olive Studio", slug:"olive-studio", templateId:"biostudio", status:"draft", updatedAt:"2026-12-15T00:00:00.000Z" },
  { id:"two", publicId:"BMW-WEB-00000000-0000-4000-8000-000000000002", publicSlug:"published-portfolio-00000000", name:"Published Portfolio", slug:"published-portfolio", templateId:"skillbridge", status:"published", updatedAt:"2026-12-14T00:00:00.000Z", currentPublishingStartsAt:"2026-12-10T00:00:00.000Z", currentPublishingExpiresAt:"2027-01-09T00:00:00.000Z", currentPublishingDaysRemaining:18, publishingEntitlementSource:"payment", publishingExpiresAt:"2027-01-09T00:00:00.000Z", continuousPublishingExpiresAt:"2027-01-09T00:00:00.000Z", publishingDaysRemaining:18, serverNow:"2026-12-22T00:00:00.000Z" },
  { id:"three", publicId:"BMW-WEB-00000000-0000-4000-8000-000000000003", name:"North Star Rentals", slug:"north-star-rentals", templateId:"tpl_rentanything_auto_v1", status:"draft", updatedAt:"2026-12-13T00:00:00.000Z" },
  { id:"four", publicId:"BMW-WEB-00000000-0000-4000-8000-000000000004", name:"Expired Landing", slug:"expired-landing", templateId:"biostudio", status:"expired", updatedAt:"2026-12-12T00:00:00.000Z" },
  { id:"gym-expired", publicId:"BMW-WEB-00000000-0000-4000-8000-000000000005", name:"Expired Gym", slug:"expired-gym", templateId:"tpl_gym_membership_manager_v1", status:"expired", updatedAt:"2026-12-11T00:00:00.000Z", publishingExpiresAt:"2026-12-20T00:00:00.000Z" },
];

describe("workspace sites dashboard", () => {
  it("renders the supplied light dashboard theme and server-provided sites", () => {
    const html = renderToStaticMarkup(<WorkspaceSites sites={sites} ownerId="test-owner" ownerEmail="owner@example.test" publicOrigin="https://bringmyweb.in" />);
    expect(html).toContain("My Sites");
    expect(html).toContain("Olive Studio");
    expect(html).toContain("Published Portfolio");
    expect(html).toContain("Publishing access ends");
    expect(html).toContain("days remaining");
    expect(html).toContain("Paid publishing plan");
    expect(html).toContain("Paid plan active");
    expect(html).toContain("Check availability");
    expect(html).not.toContain("View website");
    expect(html).toContain("Website address: /s/published-portfolio-00000000");
    expect(html).toContain('href="/s/published-portfolio-00000000"');
    expect(html).toContain("Copy link");
    expect(html).toContain("Share");
    expect(html).not.toContain('href="/s/one"');
    expect(html).toContain("North Star Rentals");
    expect(html).toContain("Open Fleet Studio");
    expect(html).toContain('href="/dashboard/sites/three/fleet"');
    expect(html).toContain("Open Gym Manager");
    expect(html).toContain("BMW-WEB-00000000-0000-4000-8000-000000000003");
    expect(html).toContain("Copy ID");
    expect(html).toContain("Share ID");
    expect(html).toContain("Expired Landing");
    expect(html).toContain("Expired");
    expect(html).toContain("Publishing access has expired. Your saved website remains in your account. Editing stays free");
    expect(html).toContain("Renew publishing");
    expect(html).toContain("Gym Manager access expired on");
    expect(html).toContain("Renew Gym Manager access");
    const billingLinks = [...html.matchAll(/href="([^"]*\/dashboard\/billing\?[^"]*)"/g)]
      .map((match) => new URL(match[1].replace(/&amp;/g, "&"), "https://bringmyweb.test"));
    expect(billingLinks.some((url) => url.searchParams.get("site") === "gym-expired" && url.searchParams.get("returnTo") === "/dashboard")).toBe(true);
    expect(billingLinks.some((url) => url.searchParams.get("site") === "four" && url.searchParams.get("returnTo") === "/dashboard")).toBe(true);
    expect(html).toContain("workspace-site-art--rentanything");
    expect(html).toContain("Published · availability not checked yet");
    expect(html).toContain("New website");
    expect(html).toContain("Delete website");
    expect(html).toContain("Rename website");
    expect(html).toContain("Preview draft");
    expect(html).toContain("Website deletion is unavailable until a supported account recovery method is linked.");
    expect(html).toContain("Delete website");
    expect(html).toContain("Refresh");
    expect(html).toContain('role="group" aria-label="Filter websites"');
    expect(html).not.toContain('role="tablist"');
    expect(html).toContain("aria-label=\"Website layout\"");
    expect(html).toContain("workspace-site-cards--grid");
  });



  it("keeps lazy cover previews on a stable fallback when a frame fails", () => {
    const source = readFileSync("src/features/sites/workspace-sites.tsx", "utf8");
    expect(source).toContain('loading="lazy"');
    expect(source).toContain('style={{ opacity: previewReady ? 1 : 0 }}');
    expect(source).toContain('onError={() => setReadyPath("")}');
    expect(source).toContain('className="workspace-site-cover-label"');
  });

  it("shows recovery separately for deletion-pending websites", () => {
    const pending: SiteSummary = {
      id: "pending-site", publicId: "BMW-WEB-PENDING", name: "Pending Website", slug: "pending-website",
      templateId: "tpl_biostudio_v1", status: "published", updatedAt: "2026-12-22T10:00:00.000Z",
      deletion: { requestedAt: "2026-12-22T09:00:00.000Z", graceUntil: "2027-01-05T09:00:00.000Z" },
      serverNow: "2026-12-22T10:00:00.000Z",
    };
    const html = renderToStaticMarkup(<WorkspaceSites sites={[pending]} ownerId="test-owner" ownerEmail="owner@example.test" />);
    expect(html).toContain("Deletion requested");
    expect(html).toContain("Website access is paused");
    expect(html).toContain("Recovery deadline");
    expect(html).not.toContain("Visit website");
    expect(html).not.toContain("Edit website");
    expect(html).not.toContain("Delete website");
  });

  it("keeps a long published address selectable and wrapped without losing copy actions", () => {
    const longSlug = "a-very-long-custom-website-address-that-still-fits-the-public-link";
    const longSite: SiteSummary = {
      id: "long-site", publicId: "BMW-WEB-LONG", publicSlug: longSlug, name: "A website with a long address",
      slug: "long-site", templateId: "tpl_biostudio_v1", status: "published",
      updatedAt: "2026-12-22T10:00:00.000Z", publishedVersion: 1,
    };
    const html = renderToStaticMarkup(<WorkspaceSites sites={[longSite]} ownerId="test-owner" ownerEmail="owner@example.test" publicOrigin="https://bringmyweb.in" />);
    expect(html).toContain("https://bringmyweb.in/s/" + longSlug);
    expect(html).toContain("Copy link");
    expect(html).toContain("Edit website link");
    expect(html).toContain("Visit website");
  });

  it("shows the exact active trial expiry and progress on My Sites", () => {
    const startedAt = new Date(Date.now() - 60_000).toISOString();
    const expiresAt = new Date(Date.now() + 23 * 60 * 60 * 1000).toISOString();
    const trialSite: SiteSummary = {
      id: "trial-site", publicId: "BMW-WEB-TRIAL", name: "Trial Website", slug: "trial-website",
      templateId: "tpl_biostudio_v1", status: "published", updatedAt: startedAt,
      trialUsed: true, trialStartedAt: startedAt, trialExpiresAt: expiresAt,
      trialStatusAvailable: true, serverNow: new Date().toISOString(), firstPublicationSource: "trial",
      publishingEntitlementSource: "trial",
    };
    const html = renderToStaticMarkup(<WorkspaceSites sites={[trialSite]} ownerId="test-owner" ownerEmail="owner@example.test" />);
    expect(html).toContain("Free trial active");
    expect(html).toContain("remaining");
    expect(html).toContain("Expires");
    expect(html).toContain("<progress");
  });

  it("keeps trial status responsive and bound to the app light/dark theme tokens", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    expect(css).toContain(".site-trial-countdown");
    expect(css).toContain("flex-wrap:wrap");
    expect(css).toContain("var(--surface");
    expect(css).toContain("var(--text");
    expect(css).toContain("var(--border");
    expect(css).toContain(".workspace-site-trial-status");
  });

  it("renders a useful empty state without inventing sample websites", () => {
    const html = renderToStaticMarkup(<WorkspaceSites sites={[]} ownerId="test-owner" ownerEmail="owner@example.test" />);
    expect(html).toContain("Your first website starts here");
    expect(html).toContain("New website");
    expect(html).toContain("Explore templates");
    expect(html).toContain('href="/templates"');
    expect(html).not.toContain("BioStudio — Olive Collection");
  });
});

describe("shared workspace navigation", () => {
  it.each([
    ["sites", "My Sites", "/dashboard"],
    ["templates", "Templates", "/templates"],
    ["billing", "Billing & Plans", "/dashboard/billing"],
    ["affiliate", "Affiliate", "/dashboard/affiliate"],
    ["settings", "Account", "/dashboard/settings"],
  ] as const)("shows exactly one active destination for %s", (active, label, href) => {
    const html = renderToStaticMarkup(<WorkspaceNavigation active={active} accountLabel="long.account@example.test" />);
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    const currentLink = html.match(/<a[^>]*aria-current="page"[^>]*>[\s\S]*?<\/a>/)?.[0];
    expect(currentLink).toContain('href="' + href + '"');
    expect(currentLink).toContain(label.replace("&", "&amp;"));
    expect(html.match(/>Sign out<\/button>/g)).toHaveLength(1);
    expect(html).toContain("long.account@example.test");
    expect(html).not.toContain("workspace-rail-links");
  });

  it("links My Sites and Template Gallery from the same left navigation", () => {
    const sitesHtml = renderToStaticMarkup(<WorkspaceNavigation active="sites" />);
    const templatesHtml = renderToStaticMarkup(<WorkspaceNavigation active="templates" />);
    expect(sitesHtml).toContain('href="/dashboard"');
    expect(sitesHtml).toContain('aria-current="page"');
    expect(sitesHtml).toContain('href="/templates"');
    expect(templatesHtml).toContain('href="/dashboard"');
    expect(templatesHtml).toContain('href="/templates"');
    expect(templatesHtml).toContain('aria-current="page"');
    expect(templatesHtml).toContain("Templates");
    expect(sitesHtml).toContain("Sign out");
    const affiliateHtml = renderToStaticMarkup(<WorkspaceNavigation active="affiliate" />);
    expect(sitesHtml).toContain('href="/dashboard/affiliate"');
    expect(templatesHtml).toContain('href="/dashboard/affiliate"');
    expect(affiliateHtml).toMatch(/<a[^>]*href="\/dashboard\/affiliate"[^>]*aria-current="page"|<a[^>]*aria-current="page"[^>]*href="\/dashboard\/affiliate"/);
    expect(affiliateHtml).not.toContain("/admin/affiliates");
    expect(sitesHtml).not.toContain("/dashboard/enquiries");
    expect(templatesHtml).not.toContain("/dashboard/enquiries");
  });
});
