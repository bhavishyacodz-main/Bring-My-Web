import { describe, expect, it } from "vitest";
import { createLatestRequestGuard } from "@/features/templates/latest-request-guard";

describe("latest request guard", () => {
  it("ignores an earlier response after a newer request begins", () => {
    const guard = createLatestRequestGuard();
    const first = guard.begin();
    const second = guard.begin();
    expect(guard.isCurrent(first)).toBe(false);
    expect(guard.isCurrent(second)).toBe(true);
  });

  it("invalidates pending responses when the media picker closes", () => {
    const guard = createLatestRequestGuard();
    const pending = guard.begin();
    guard.invalidate();
    expect(guard.isCurrent(pending)).toBe(false);
    const reopened = guard.begin();
    expect(guard.isCurrent(reopened)).toBe(true);
  });

  it("ignores a completed upload after the picker has been closed", () => {
    const uploads = createLatestRequestGuard();
    const pendingUpload = uploads.begin();

    // Closing the dialog invalidates the in-flight upload's UI completion.
    uploads.invalidate();

    expect(uploads.isCurrent(pendingUpload)).toBe(false);
    const nextUpload = uploads.begin();
    expect(uploads.isCurrent(pendingUpload)).toBe(false);
    expect(uploads.isCurrent(nextUpload)).toBe(true);
  });
});
