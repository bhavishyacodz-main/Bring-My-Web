import { beforeEach, describe, expect, it, vi } from "vitest";

const { createClientMock } = vi.hoisted(() => ({ createClientMock: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: createClientMock }));

import { GET } from "@/app/api/billing/trials/route";

const ownerId="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const siteId="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const trialId="cccccccc-cccc-4ccc-8ccc-cccccccccccc";

beforeEach(()=>vi.clearAllMocks());

describe("customer trial history API",()=>{
  it("returns paginated trial records with a single batched entitlement lookup",async()=>{
    const query={
      select:vi.fn().mockReturnThis(),
      eq:vi.fn().mockReturnThis(),
      order:vi.fn().mockReturnThis(),
      range:vi.fn().mockResolvedValue({data:[{
        id:trialId,site_id:siteId,template_id:"tpl_biostudio_v1",
        site_name_snapshot:"Original site name",
        activated_at:"2026-12-20T10:00:00.000Z",
        expires_at:"2026-12-21T10:00:00.000Z",
      }],error:null}),
    };
    const rpc=vi.fn().mockResolvedValue({data:[{
      site_id:siteId,entitled:false,total_expires_at:"2026-12-21T10:00:00.000Z",
      entitlement_source:"trial",
    }],error:null});
    createClientMock.mockResolvedValue({
      auth:{getUser:vi.fn().mockResolvedValue({data:{user:{id:ownerId}},error:null})},
      from:vi.fn().mockReturnValue(query),
      rpc,
    });
    const response=await GET(new Request("https://example.test/api/billing/trials?limit=25&offset=0"));
    const result=await response.json();
    expect(response.status).toBe(200);
    expect(result.trials[0].site_name).toBe("Original site name");
    expect(result.trials[0].current_entitlement_status).toBe("no_active_access");
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("get_my_site_publication_entitlements",{p_site_ids:[siteId]});
    expect(response.headers.get("cache-control")).toContain("no-store");
  });

  it("rejects invalid pagination before reading history",async()=>{
    createClientMock.mockResolvedValue({
      auth:{getUser:vi.fn().mockResolvedValue({data:{user:{id:ownerId}},error:null})},
      from:vi.fn(),
    });
    const response=await GET(new Request("https://example.test/api/billing/trials?limit=500"));
    expect(response.status).toBe(400);
  });

  it("requires an authenticated customer",async()=>{
    createClientMock.mockResolvedValue({
      auth:{getUser:vi.fn().mockResolvedValue({data:{user:null},error:null})},
    });
    const response=await GET(new Request("https://example.test/api/billing/trials"));
    expect(response.status).toBe(401);
  });
});
