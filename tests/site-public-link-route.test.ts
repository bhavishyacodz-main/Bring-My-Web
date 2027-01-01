import { beforeEach, describe, expect, it, vi } from "vitest";
const { client, sameOrigin } = vi.hoisted(() => ({ client: vi.fn(), sameOrigin: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: client }));
vi.mock("@/lib/security/request-origin", () => ({ isSameOriginRequest: sameOrigin }));
import { PATCH } from "@/app/api/sites/[siteId]/public-link/route";
import { isCustomPublicLinkSlug, normalizePublicLinkSlug } from "@/features/sites/public-link-slug";
import { toSiteSummary } from "@/features/sites/site-types";

const siteId = "10000000-0000-4000-8000-000000000001";
const context = { params: Promise.resolve({ siteId }) };
const req = (body: unknown) => new Request("https://example.test/api/sites/"+siteId+"/public-link", {
  method:"PATCH", headers:{"content-type":"application/json"}, body:JSON.stringify(body),
});
const configure = (data: unknown, error: unknown = null, user: unknown = {id: "owner"}) => {
  const rpc = vi.fn().mockResolvedValue({data,error});
  client.mockResolvedValue({auth:{getUser:vi.fn().mockResolvedValue({data:{user},error:null})},rpc});
  return rpc;
};
beforeEach(() => { vi.clearAllMocks(); sameOrigin.mockReturnValue(true); });
describe("public link changes", () => {
  it("normalizes the address, uses the owner-scoped RPC and verifies readback", async () => {
    const rpc=configure([{site_id:siteId,public_slug:"my-shop"}]);
    const res=await PATCH(req({slug:" My-Shop "}),context);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(rpc).toHaveBeenCalledExactlyOnceWith("change_site_public_link",{p_site_id:siteId,p_slug:"my-shop"});
    expect(await res.json()).toEqual({ok:true,siteId,publicSlug:"my-shop"});
  });
  it("rejects invalid and forged input before calling the RPC",async ()=>{
    const rpc=configure(null);
    for(const body of [{slug:"a"},{slug:"a/b"},{slug:"a--b"},{slug:"name-deadbeef"},{slug:siteId},{slug:"www.example.com"},{slug:"abc\n"},{slug:"valid",userId:"fake"}]){
      expect((await PATCH(req(body),context)).status).toBe(400);
    }
    expect(rpc).not.toHaveBeenCalled();
  });
  it("requires same origin and authentication",async ()=>{
    sameOrigin.mockReturnValue(false);
    const rpc=configure(null,null,null);
    expect((await PATCH(req({slug:"my-shop"}),context)).status).toBe(403);
    sameOrigin.mockReturnValue(true);
    expect((await PATCH(req({slug:"my-shop"}),context)).status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });
  it.each([["23505",409],["P0002",404],["54000",409],["55000",409],["PGRST202",503]])("maps database failure %s safely",async (code,status)=>{
    configure(null,{code});
    expect((await PATCH(req({slug:"my-shop"}),context)).status).toBe(status);
  });
  it("fails closed if RPC returns a different address",async ()=>{
    configure([{site_id:siteId,public_slug:"another-shop"}]);
    expect((await PATCH(req({slug:"my-shop"}),context)).status).toBe(503);
  });
  it("uses the server-provided canonical alias and retains pre-migration fallback",()=>{
    const record={id:siteId,public_id:"BMW-WEB-ABCD1234-0000-4000-8000-000000000001",name:"Shop",slug:"shop",template_id:"tpl",status:"published",updated_at:"2027-01-01T00:00:00Z"};
    expect(toSiteSummary({...record,public_slug:"my-shop"}).publicSlug).toBe("my-shop");
    expect(toSiteSummary(record).publicSlug).toBe("shop-abcd1234");
    expect(isCustomPublicLinkSlug(normalizePublicLinkSlug(" My-Shop "))).toBe(true);
  });
});
