import { describe, expect, it } from "vitest";
import { detectInAppBrowser, isBringMyWebAppPath } from "@/features/auth/in-app-browser";

describe("in-app browser detection", () => {
  it("detects Instagram on Android", () => {
    expect(detectInAppBrowser("Mozilla/5.0 (Linux; Android 16) Instagram 400.0.0.0.0"))
      .toEqual({ app: "instagram", platform: "android" });
  });

  it("detects Instagram on iPhone", () => {
    expect(detectInAppBrowser("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Instagram"))
      .toEqual({ app: "instagram", platform: "ios" });
  });

  it("detects Facebook in-app browsers", () => {
    expect(detectInAppBrowser("Mozilla/5.0 (iPhone) FBAN/FBIOS; FBAV/500.0"))
      .toEqual({ app: "facebook", platform: "ios" });
    expect(detectInAppBrowser("Mozilla/5.0 (Linux; Android 16) FB_IAB"))
      .toEqual({ app: "facebook", platform: "android" });
  });

  it("does not classify Chrome or Safari as an in-app browser", () => {
    expect(detectInAppBrowser("Mozilla/5.0 (Linux; Android 16) Chrome/131.0 Mobile Safari/537.36"))
      .toBeNull();
    expect(detectInAppBrowser("Mozilla/5.0 (iPhone) Version/18.0 Mobile Safari/604.1"))
      .toBeNull();
  });
});

describe("BringMyWeb app route allowlist", () => {
  it("allows the landing page and first-party app routes", () => {
    expect(isBringMyWebAppPath("/")).toBe(true);
    expect(isBringMyWebAppPath("/login")).toBe(true);
    expect(isBringMyWebAppPath("/templates/biostudio")).toBe(true);
    expect(isBringMyWebAppPath("/dashboard/sites/123/edit")).toBe(true);\n    expect(isBringMyWebAppPath("/sites/123/edit")).toBe(true);\n    expect(isBringMyWebAppPath("/sites/new")).toBe(true);
  });

  it("does not show the prompt on customer website routes", () => {
    expect(isBringMyWebAppPath("/my-gym")).toBe(false);
    expect(isBringMyWebAppPath("/published/my-gym")).toBe(false);\n    expect(isBringMyWebAppPath("/sites/my-gym")).toBe(false);
  });
});
