import { expect, it, vi } from "vitest";
const { user, sites } = vi.hoisted(() => ({ user: vi.fn(), sites: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({auth:{getUser:user}}) }));
vi.mock("@/server/sites/list-sites", () => ({ listSitesForUser: sites }));
vi.mock("@/server/billing/list-commercial-plans", () => ({
  listCommercialPlansForSites: async (_sites:unknown,plans:unknown)=>plans,
  listPublicCommercialPlans: async () => ["tpl_biostudio_v1","tpl_skillbridge_education_v1","tpl_gym_membership_manager_v1"].map(templateId => ({templateId})),
}));
import { GET } from "@/app/api/billing/plans/route";
it("limits public plans to the gallery and preserves owned renewals without sharing cached results", async () => {
  user.mockResolvedValueOnce({data:{user:null},error:{name:"AuthSessionMissingError"}});
  expect(await (await GET()).json()).toEqual({plans:[{templateId:"tpl_skillbridge_education_v1"}]});
  expect(sites).not.toHaveBeenCalled();
  user.mockResolvedValueOnce({data:{user:{id:"owner"}}});
  sites.mockResolvedValueOnce([{templateId:"tpl_biostudio_v1"}]);
  const response = await GET();
  expect(sites).toHaveBeenCalledWith("owner");
  expect(response.headers.get("Cache-Control")).toContain("no-store");
  expect(await response.json()).toEqual({plans:[{templateId:"tpl_biostudio_v1"},{templateId:"tpl_skillbridge_education_v1"}]});
});
