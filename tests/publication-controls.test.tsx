import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import PublicationControls, { trialPlanLabel, PublicationHistory, getPublicationBlockers, getPublicationOfferLabel, getPublicationPresentation, getPublicSitePath, isDraftAlreadyPublished, isPublicationRestoreDisabled } from "@/features/templates/publication-controls";

const publications = [
  {
    publication_version: 4, source_draft_revision: 9, template_id: "tpl_bio",
    template_version: "1.0.0", content_schema_version: 1, snapshot_checksum: "a".repeat(32),
    action: "rollback" as const, based_on_publication_version: 1,
    created_at: "2026-12-21T00:00:00.000Z",
  },
  {
    publication_version: 3, source_draft_revision: 8, template_id: "tpl_bio",
    template_version: "1.0.0", content_schema_version: 1, snapshot_checksum: "b".repeat(32),
    action: "publish" as const, based_on_publication_version: null,
    created_at: "2026-12-20T00:00:00.000Z",
  },
];

describe("publication controls UI contracts", () => {
  it("recognizes only the latest current publication of the exact draft revision", () => {
    expect(isDraftAlreadyPublished(4, publications[0], 9)).toBe(true);
    expect(isDraftAlreadyPublished(3, publications[0], 9)).toBe(false);
    expect(isDraftAlreadyPublished(4, publications[0], 10)).toBe(false);
    expect(isDraftAlreadyPublished(4, undefined, 9)).toBe(false);
    expect(isDraftAlreadyPublished(null, publications[0], 9)).toBe(false);
  });
  it("does not advertise an expired publication as live or link to its offline public URL", () => {
    expect(getPublicationPresentation(3, false)).toEqual({ status: "Offline", publicUrlAvailable: false });
    expect(getPublicationPresentation(3, true)).toEqual({ status: "Live", publicUrlAvailable: true });
    expect(getPublicationPresentation(null, false)).toEqual({ status: "Draft", publicUrlAvailable: false });
    expect(getPublicationPresentation(0, true)).toEqual({ status: "Draft", publicUrlAvailable: false });
    expect(getPublicationPresentation(Number.NaN, true)).toEqual({ status: "Draft", publicUrlAvailable: false });
    expect(getPublicationPresentation(3, true, false)).toEqual({ status: "Status unavailable", publicUrlAvailable: false });
  });

  it("only exposes a public website path for a valid, currently entitled publication", () => {
    const siteId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    expect(getPublicSitePath(siteId, 2, true)).toBe("/s/" + siteId);
    expect(getPublicSitePath(siteId, null, true)).toBeNull();
    expect(getPublicSitePath(siteId, 2, false)).toBeNull();
    expect(getPublicSitePath(siteId, 0, true)).toBeNull();
    expect(getPublicSitePath("site/id", 2, true)).toBe("/s/site%2Fid");
    expect(getPublicSitePath(siteId, 2, true, false)).toBeNull();
    expect(getPublicSitePath(siteId, 2, true, true, "my-shop")).toBe("/s/my-shop");
    expect(getPublicSitePath(siteId, 2, true, true, "https://other.example")).toBe("/s/" + siteId);
    expect(getPublicSitePath(siteId, 2, true, true, "my-shop", false)).toBeNull();
    expect(getPublicationPresentation(2, true, true, false)).toEqual({status:"Offline",publicUrlAvailable:false});
  });

  it("blocks version restoration when publishing entitlement is inactive", () => {
    expect(isPublicationRestoreDisabled(false, false)).toBe(true);
    expect(isPublicationRestoreDisabled(false, undefined)).toBe(true);
    expect(isPublicationRestoreDisabled(false, true)).toBe(false);
    expect(isPublicationRestoreDisabled(true, true)).toBe(true);
  });

  it("links to the authenticated private draft preview from publication controls", () => {
    const source = readFileSync("src/features/templates/publication-controls.tsx", "utf8");
    expect(source).toContain('href={"/dashboard/sites/" + encodeURIComponent(siteId) + "/preview"}');
    expect(source).toContain("Preview private draft");
  });

  it("keeps publish disabled and explains the unsaved-draft gate", () => {
    const html = renderToStaticMarkup(
      <PublicationControls
        siteId="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
        draftRevision={9}
        hasUnsavedChanges
        saving={false}
        documentValid
      />,
    );
    expect(html).toContain("Save your draft before publishing.");
    expect(html).toContain("Website status");
    expect(html).toContain("Checking status…");
    expect(html).toContain("disabled");
  });

  it("renders immutable version history and marks the current rollback as current", () => {
    const html = renderToStaticMarkup(
      <PublicationHistory
        publications={publications}
        currentVersion={4}
        working={false}
        onRollback={() => undefined}
      />,
    );
    expect(html).toContain("Version 4");
    expect(html).toContain("Restored version");
    expect(html).toContain("Version 3");
    expect(html).toContain("Published");
    expect(html).toContain("Current");
    expect(html).toContain("Restore this version");
  });


  it("offers a way to load older publication versions", () => {
    const html = renderToStaticMarkup(
      <PublicationHistory
        publications={publications}
        currentVersion={4}
        working={false}
        onRollback={() => undefined}
        nextBeforeVersion={3}
        loadingOlder
        onLoadOlder={() => undefined}
      />,
    );
    expect(html).toContain("Loading older versions…");
    expect(html).toContain("disabled");
  });


  it("keeps older history readable when the publishing entitlement has expired", () => {
    const html = renderToStaticMarkup(
      <PublicationHistory
        publications={publications}
        currentVersion={4}
        working={false}
        restoreDisabled
        onRollback={() => undefined}
        nextBeforeVersion={3}
        onLoadOlder={() => undefined}
      />,
    );
    const restoreEnd = html.indexOf(">Restore this version</button>");
    const restoreStart = html.lastIndexOf("<button", restoreEnd);
    const olderEnd = html.indexOf(">Load older versions</button>");
    const olderStart = html.lastIndexOf("<button", olderEnd);
    expect(html.slice(restoreStart, restoreEnd)).toContain("disabled");
    expect(html.slice(olderStart, olderEnd)).not.toContain("disabled");
  });

  it("does not offer restore for the current publication", () => {
    const html = renderToStaticMarkup(
      <PublicationHistory
        publications={[publications[0]]}
        currentVersion={4}
        working={false}
        onRollback={() => undefined}
      />,
    );
    expect(html).toContain("Current");
    expect(html).not.toContain("Restore this version");
  });

  it("never shows an expired-period warning alongside permanent complimentary publishing", () => {
    const blockers = [
      "Your complimentary publishing period has ended. Renew publishing access to make this website public again.",
      "One or more draft images are missing, inaccessible or do not belong to this website.",
    ];
    const codes = ["PUBLISHING_ENTITLEMENT_REQUIRED", "MEDIA_REFERENCES_INVALID"] as const;
    expect(getPublicationBlockers(blockers, true, [...codes])).toEqual([
      "One or more draft images are missing, inaccessible or do not belong to this website.",
    ]);
    expect(getPublicationBlockers(blockers, false, [...codes])).toEqual(blockers);
    expect(getPublicationBlockers(blockers, true, ["MEDIA_REFERENCES_INVALID", "MEDIA_REFERENCES_INVALID"])).toEqual(blockers);
  });

  it("labels complimentary publishing as 100 percent off and zero rupees", () => {
    expect(getPublicationOfferLabel(true)).toBe("Publish website · Free");
    expect(getPublicationOfferLabel(false)).toBe("Publish website");
    expect(getPublicationOfferLabel(undefined)).toBe("Publish website");
  });
  
  it("offers the free 24-hour trial only when the server confirms eligibility", () => {
    expect(getPublicationOfferLabel(false, false, true)).toBe("Start 24-hour free trial");
    expect(getPublicationOfferLabel(false, true, true)).toBe("Publish changes");
    expect(getPublicationOfferLabel(false, false, false)).toBe("Publish website");
  });

  it("keeps validity separate from unsaved state", () => {
    const html = renderToStaticMarkup(
      <PublicationControls
        siteId="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
        draftRevision={9}
        hasUnsavedChanges={false}
        saving={false}
        documentValid={false}
      />,
    );
    expect(html).toContain("Fix document validation issues before publishing.");
    expect(html).not.toContain("Save your draft before publishing.");
  });
});

it("offers paid publishing before and during a trial without double-selling existing access", () => {
  const draft = { canPublish: true, publicationEnabled: true, publishingEntitled: false, complimentaryPublishing: false, trialEligible: true };
  expect(trialPlanLabel(draft)).toBe("Choose a paid plan");
  const active = { ...draft, trialEligible: false, publishingEntitled: true };
  expect(trialPlanLabel({ ...active, entitlementSource: "trial" })).toBe("Upgrade to a paid plan");
  expect(trialPlanLabel({ ...active, entitlementSource: "payment" })).toBeNull();
  expect(trialPlanLabel({ ...draft, complimentaryPublishing: true })).toBeNull();
  expect(trialPlanLabel({ ...draft, canPublish: false })).toBeNull();
  expect(trialPlanLabel(null)).toBeNull();
});
