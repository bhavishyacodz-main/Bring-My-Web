import { describe, expect, it, vi } from "vitest";

const { redirectMock } = vi.hoisted(() => ({ redirectMock: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: redirectMock }));

import SignupPage from "../src/app/signup/page";

function redirectTo(path: string): never {
  throw new Error(`REDIRECT:${path}`);
}

describe("Google-only registration route", () => {
  it("redirects new customers to Google-first sign-in and preserves a safe destination", async () => {
    redirectMock.mockImplementation(redirectTo);

    await expect(
      SignupPage({ searchParams: Promise.resolve({ next: "/dashboard/sites?tab=drafts" }) }),
    ).rejects.toThrow(
      "REDIRECT:/login?message=google-only-signup&next=%2Fdashboard%2Fsites%3Ftab%3Ddrafts",
    );
  });

  it("does not preserve an external redirect destination", async () => {
    redirectMock.mockImplementation(redirectTo);

    await expect(
      SignupPage({ searchParams: Promise.resolve({ next: "//outside.example/path" }) }),
    ).rejects.toThrow("REDIRECT:/login?message=google-only-signup&next=%2Fdashboard");
  });
});
