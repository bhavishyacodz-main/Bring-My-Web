import { expect, it, vi } from "vitest";
import { checkDeployment } from "@/lib/deployment-environment";
import { isOwnerUserId } from "@/server/auth/require-owner";

const staging: NodeJS.ProcessEnv = {
  NODE_ENV: "test",
  BMW_ENVIRONMENT: "staging",
  BMW_STAGING_PROJECT_REF: "abcdefghijklmnopqrst",
  NEXT_PUBLIC_SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co",
  RAZORPAY_MODE: "test",
  RAZORPAY_KEY_ID: "rzp_test_example",
  BILLING_LIVE_COMMERCIAL_APPROVED: "false",
  NEXT_PUBLIC_APP_URL: "http://localhost:3000",
  APP_URL: "http://localhost:3000",
};
it("permits isolated staging and leaves existing unlabelled services unchanged", () => {
  expect(() => checkDeployment(staging)).not.toThrow();
  expect(() => checkDeployment({ ...staging, BMW_ENVIRONMENT: undefined })).not.toThrow();
});
it.each([
  { BMW_ENVIRONMENT: "stage" },
  { RENDER_GIT_BRANCH: "perfection-started-0.1", BMW_ENVIRONMENT: undefined },
  { VERCEL_GIT_COMMIT_REF: "editing-plus-web-betterment" },
  { BMW_STAGING_PROJECT_REF: undefined },
  { BMW_STAGING_PROJECT_REF: "noclvtkwkgyxatfjokra", NEXT_PUBLIC_SUPABASE_URL: "https://noclvtkwkgyxatfjokra.supabase.co" },
  { NEXT_PUBLIC_SUPABASE_URL: "https://noclvtkwkgyxatfjokra.supabase.co" },
  { RAZORPAY_MODE: "live" },
  { RAZORPAY_KEY_ID: "rzp_live_example" },
  { BILLING_LIVE_COMMERCIAL_APPROVED: "true" },
  { RENDER_EXTERNAL_URL: "https://other.example" },
  { BMW_ENVIRONMENT: "production" },
])("rejects mixed environments %j", (override) => {
  expect(() => checkDeployment({ ...staging, ...override })).toThrow();
});
it("requires independently configured staging owner IDs", () => {
  vi.stubEnv("BMW_ENVIRONMENT", "staging");
  vi.stubEnv("BRINGMYWEB_OWNER_USER_IDS", "example-owner");
  try {
    expect(isOwnerUserId("fb2b2cea-8306-4326-b8a4-0d1c6a71f71d")).toBe(false);
    expect(isOwnerUserId("example-owner")).toBe(true);
  } finally { vi.unstubAllEnvs(); }
});
