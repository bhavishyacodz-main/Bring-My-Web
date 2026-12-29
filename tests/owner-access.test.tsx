import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ownerQrSource } from "@/features/billing/owner-qr";
import AffiliatePayouts from "@/app/dashboard/owner/affiliates/page";

const gates = vi.hoisted(() => ({ owner: vi.fn(), mfa: vi.fn() }));
vi.mock("@/server/auth/require-owner", () => ({ requireOwnerUser: gates.owner }));
vi.mock("@/server/auth/owner-step-up", () => ({ hasOwnerStepUp: gates.mfa }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));
vi.mock("@/features/billing/owner-mfa-gate", () => ({ OwnerMfaGate: () => <p>Verification required</p> }));
vi.mock("@/features/affiliate/dashboard", () => ({
  AffiliateDashboard: ({ owner, page }: { owner: boolean; page: string }) =>
    <p>{owner ? "Owner payouts" : "Referrals"} {page}</p>,
}));

describe("Owner affiliate access", () => {
  it("keeps raw and SDK-provided QR images local", () => {
    const svg = '<svg fill="#000"></svg>';
    for (const input of [svg, "data:image/svg+xml;utf-8," + svg]) {
      const src = ownerQrSource(input);
      expect(src.startsWith("data:image/svg+xml;")).toBe(true);
      expect(decodeURIComponent(src.split(",")[1])).toBe(svg);
    }
    expect(ownerQrSource("/invalid")).toBe("");
    expect(ownerQrSource("https://example.org/image")).toBe("");
  });

  it("shows verification inline and renders the requested page only after MFA", async () => {
    gates.owner.mockResolvedValue({ id: "owner" });
    gates.mfa.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const props = { searchParams: Promise.resolve({ page: "2" }) };
    const locked = renderToStaticMarkup(await AffiliatePayouts(props));
    expect(gates.owner).toHaveBeenCalledWith("/dashboard/owner/affiliates");
    expect(locked).toContain("Verification required");
    expect(locked).not.toContain("Owner payouts");
    expect(renderToStaticMarkup(await AffiliatePayouts(props))).toContain("Owner payouts 2");
  });
});
