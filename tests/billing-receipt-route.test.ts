import { beforeEach, describe, expect, it, vi } from "vitest";

const { createClientMock, createServiceClientMock } = vi.hoisted(() => ({
  createClientMock:vi.fn(),
  createServiceClientMock:vi.fn(),
}));
vi.mock("@/lib/supabase/server",()=>({createClient:createClientMock}));
vi.mock("@/lib/supabase/service",()=>({createServiceClient:createServiceClientMock}));

import { GET } from "@/app/api/billing/orders/[orderId]/receipt/route";

const ownerId="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const orderId="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

beforeEach(()=>vi.clearAllMocks());

describe("verified billing receipt",()=>{
  it("downloads a receipt built from the authenticated verified payment record",async()=>{
    const orderQuery={
      select:vi.fn().mockReturnThis(),
      eq:vi.fn().mockReturnThis(),
      maybeSingle:vi.fn().mockResolvedValue({data:{
        id:orderId,owner_id:ownerId,site_id:"cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        site_name_snapshot:"<Original Website>",template_id:"tpl_biostudio_v1",
        duration_days:30,base_price_inr:500,discount_percent:0,amount_due_inr:500,
        currency:"INR",status:"paid",razorpay_payment_id:"pay_12345678",
        created_at:"2026-12-20T10:00:00.000Z",paid_at:"2026-12-20T10:05:00.000Z",
      },error:null}),
    };
    createClientMock.mockResolvedValue({
      auth:{getUser:vi.fn().mockResolvedValue({data:{user:{id:ownerId}},error:null})},
      from:vi.fn().mockReturnValue(orderQuery),
    });
    createServiceClientMock.mockReturnValue({
      from:vi.fn().mockReturnValue({
        select:vi.fn().mockReturnThis(),
        eq:vi.fn().mockReturnThis(),
        order:vi.fn().mockResolvedValue({data:[{provider_mode:"live"}],error:null}),
      }),
    });
    const response=await GET(new Request("https://example.test/receipt"),{params:Promise.resolve({orderId})});
    const html=await response.text();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-disposition")).toContain("attachment");
    expect(html).toContain("&lt;Original Website&gt;");
    expect(html).toContain("Live Mode");
    expect(html).toContain("not a GST tax invoice");
  });

  it("does not issue a receipt for an unpaid order",async()=>{
    const orderQuery={
      select:vi.fn().mockReturnThis(),
      eq:vi.fn().mockReturnThis(),
      maybeSingle:vi.fn().mockResolvedValue({data:{id:orderId,status:"pending"},error:null}),
    };
    createClientMock.mockResolvedValue({
      auth:{getUser:vi.fn().mockResolvedValue({data:{user:{id:ownerId}},error:null})},
      from:vi.fn().mockReturnValue(orderQuery),
    });
    const response=await GET(new Request("https://example.test/receipt"),{params:Promise.resolve({orderId})});
    expect(response.status).toBe(409);
  });
});
