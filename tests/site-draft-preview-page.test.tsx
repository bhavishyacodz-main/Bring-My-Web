import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const { requireUserMock, getDraftMock, getDeletionMock, notFoundMock } = vi.hoisted(() => ({
  requireUserMock: vi.fn(),
  getDraftMock: vi.fn(),
  getDeletionMock: vi.fn(),
  notFoundMock: vi.fn(() => { throw new Error("NOT_FOUND"); }),
}));

vi.mock("@/server/auth/require-user", () => ({ requireUser: requireUserMock }));
vi.mock("@/server/sites/get-site-draft", () => ({ getSiteDraftForUser: getDraftMock }));
vi.mock("@/server/sites/site-deletion", () => ({ getSiteDeletionRequestForUser: getDeletionMock }));
vi.mock("next/navigation", () => ({ notFound: notFoundMock }));
vi.mock("@/features/sites/site-draft-preview-renderer", () => ({
  SiteDraftPreviewRenderer: ({ templateId }: { templateId: string }) => <div data-testid="template-preview">{templateId}</div>,
}));

import SiteDraftPreviewPage, { metadata } from "@/app/dashboard/sites/[siteId]/preview/page";

const siteId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const document = {
  site: { title: "Private draft", description: "Draft only" },
  sections: [],
  metadata: {},
};

describe("owner-only draft preview page", () => {
  it("renders the authenticated owner's draft without using a public publication", async () => {
    requireUserMock.mockResolvedValue({ id: "owner-id" });
    getDraftMock.mockResolvedValue({
      id: siteId, name: "Private draft", templateId: "tpl_biostudio_v1",
      document, revision: 2, publicId: "BMW-WEB-PRIVATE", slug: "private",
    });
    getDeletionMock.mockResolvedValue(null);
    const element = await SiteDraftPreviewPage({ params: Promise.resolve({ siteId }) });
    const html = renderToStaticMarkup(element);
    expect(requireUserMock).toHaveBeenCalledWith("/dashboard/sites/" + siteId + "/preview");
    expect(getDraftMock).toHaveBeenCalledWith("owner-id", siteId);
    expect(html).toContain("Private draft");
    expect(html).toContain("Private draft preview");
    expect(html).toContain("Your published website is unchanged");
    expect(html).toContain("tpl_biostudio_v1");
    expect(html).toContain("/dashboard/sites/" + siteId + "/edit");
  });

  it("renders a cover without editor navigation and with the owner-verified marker", async () => {
    requireUserMock.mockResolvedValue({ id: "owner-id" });
    getDraftMock.mockResolvedValue({ id: siteId, name: "Private draft", templateId: "tpl_birthday_surprise_v1", document });
    getDeletionMock.mockResolvedValue(null);
    const html = renderToStaticMarkup(await SiteDraftPreviewPage({ params: Promise.resolve({ siteId }), searchParams: Promise.resolve({ cover: "1" }) }));
    expect(html).toContain('data-site-id="' + siteId + '"');
    expect(html).toContain("workspace-draft-cover-canvas");
    expect(html).not.toContain("Back to editor");
    expect(getDraftMock).toHaveBeenCalledWith("owner-id", siteId);
  });

  it("does not render a cover for a site the requester does not own", async () => {
    requireUserMock.mockResolvedValue({ id: "other-owner" });
    getDraftMock.mockResolvedValue(null);
    getDeletionMock.mockResolvedValue(null);
    await expect(SiteDraftPreviewPage({ params: Promise.resolve({ siteId }), searchParams: Promise.resolve({ cover: "1" }) })).rejects.toThrow("NOT_FOUND");
    expect(getDraftMock).toHaveBeenCalledWith("other-owner", siteId);
    notFoundMock.mockClear();
  });

  it("keeps draft previews out of search indexes", () => {
    expect(metadata).toMatchObject({ robots: { index: false, follow: false, noarchive: true } });
  });

  it("does not render a website while a deletion request is pending", async () => {
    requireUserMock.mockResolvedValue({ id: "owner-id" });
    getDraftMock.mockResolvedValue({
      id: siteId, name: "Private draft", templateId: "tpl_biostudio_v1", document,
    });
    getDeletionMock.mockResolvedValue({ requestedAt: "2026-12-25T00:00:00.000Z", graceUntil: "2027-01-24T00:00:00.000Z" });
    await expect(SiteDraftPreviewPage({ params: Promise.resolve({ siteId }) })).rejects.toThrow("NOT_FOUND");
    expect(notFoundMock).toHaveBeenCalledOnce();
  });
});
