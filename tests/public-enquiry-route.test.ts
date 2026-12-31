import { beforeEach, describe, expect, it, vi } from "vitest";

const { rpcMock, createPublicClientMock, publicationMock } = vi.hoisted(() => ({
  rpcMock: vi.fn(),
  createPublicClientMock: vi.fn(),
  publicationMock: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/server/sites/public-supabase-client", () => ({
  createPublicSupabaseClient: createPublicClientMock,
}));

vi.mock("@/server/sites/public-site", () => ({getPublicSitePublication:publicationMock}));
import {parsePackage,seed} from "@/features/designs/package";
import menu from "@/features/designs/menu.json";
import { POST } from "@/app/api/public/sites/[siteId]/enquiries/route";

const siteId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const validPayload = {
  submissionId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  name: "Student Name",
  email: "student@example.invalid",
  phone: "",
  message: "Please send course details.",
  consent: true,
  website: "",
};

function request(payload: unknown, origin = "https://bringmyweb.test", contentType = "application/json") {
  return new Request("https://bringmyweb.test/api/public/sites/" + siteId + "/enquiries", {
    method: "POST",
    headers: { origin, "content-type": contentType },
    body: JSON.stringify(payload),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("APP_URL", "https://bringmyweb.test");
  rpcMock.mockResolvedValue({ data: true, error: null });
  createPublicClientMock.mockReturnValue({ rpc: rpcMock });
});

describe("public website enquiry route", () => {
  it("stores a validated, consented enquiry through the bounded database function", async () => {
    const response = await POST(request(validPayload), { params: Promise.resolve({ siteId }) });
    expect(response.status).toBe(201);
    expect(rpcMock).toHaveBeenCalledWith("submit_public_site_enquiry", {
      p_site_id: siteId,
      p_name: "Student Name",
      p_email: "student@example.invalid",
      p_phone: "",
      p_message: "Please send course details.",
      p_consent: true,
      p_honeypot: "",
      p_submission_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    });
  });

  it("accepts Gym Membership Manager enquiries through the shared route", async () => {
    const gymPayload = {
      submissionId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      name: "Gym Visitor",
      email: "",
      phone: "+919876543210",
      message: "Membership enquiry: Monthly. Please contact me.",
      consent: true,
      website: "",
    };
    const response = await POST(request(gymPayload), { params: Promise.resolve({ siteId }) });
    expect(response.status).toBe(201);
    expect(rpcMock).toHaveBeenCalledWith("submit_public_site_enquiry", expect.objectContaining({
      p_name: "Gym Visitor",
      p_phone: "+919876543210",
      p_message: "Membership enquiry: Monthly. Please contact me.",
      p_consent: true,
    }));
  });

  it("rejects JSONP and other non-JSON media types", async () => {
    const response = await POST(
      request(validPayload, "https://bringmyweb.test", "application/jsonp"),
      { params: Promise.resolve({ siteId }) },
    );
    expect(response.status).toBe(415);
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("rejects malformed submission IDs before calling the database", async () => {
    const response = await POST(request({ ...validPayload, submissionId: "not-a-uuid" }), { params: Promise.resolve({ siteId }) });
    expect(response.status).toBe(400);
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("rejects phone numbers without a valid digit count", async () => {
    const response = await POST(request({ ...validPayload, email: "", phone: "-----" }), { params: Promise.resolve({ siteId }) });
    expect(response.status).toBe(400);
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("rejects missing consent before calling the database", async () => {
    const response = await POST(request({ ...validPayload, consent: false }), { params: Promise.resolve({ siteId }) });
    expect(response.status).toBe(400);
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("rejects cross-origin requests", async () => {
    const response = await POST(request(validPayload, "https://attacker.invalid"), { params: Promise.resolve({ siteId }) });
    expect(response.status).toBe(403);
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("maps the database hourly enquiry rate limit to HTTP 429", async () => {
    rpcMock.mockResolvedValue({ data: null, error: { code: "P0001", message: "Enquiry rate limit reached" } });
    const response = await POST(request(validPayload), { params: Promise.resolve({ siteId }) });
    expect(response.status).toBe(429);
  });

  it("does not misreport an expired publishing entitlement as an enquiry rate limit", async () => {
    rpcMock.mockResolvedValue({ data: null, error: { code: "P0001", message: "PUBLISH_ENTITLEMENT_REQUIRED" } });
    const response = await POST(request(validPayload), { params: Promise.resolve({ siteId }) });
    expect(response.status).toBe(410);
  });

  it("fails closed when the published SkillBridge site is unavailable", async () => {
    rpcMock.mockResolvedValue({ data: false, error: null });
    const response = await POST(request(validPayload), { params: Promise.resolve({ siteId }) });
    expect(response.status).toBe(404);
  });
});

it("validates named responses and records canonical form labels instead of visitor-supplied messages", async()=>{
  const spec=parsePackage({...menu,version:2,forms:[{id:"cake",title:"Cake inquiry",fields:[{id:"size",label:"Cake size",type:"select",required:true,choices:["500g","1kg"]}]}],layout:{tag:"div",children:[{tag:"h1",text:"Bakery"},{tag:"menu"},{tag:"registration",formId:"cake"}]}});
  publicationMock.mockResolvedValue({templateId:"tpl_product_catalogue_v1",document:seed(spec)});
  const payload={...validPayload,phone:"9876543210",formId:"cake",answers:{size:"1kg"},message:"Untrusted text"};
  const context={params:Promise.resolve({siteId})};
  expect((await POST(request(payload),context)).status).toBe(201);
  expect(rpcMock).toHaveBeenCalledWith("submit_public_site_enquiry",expect.objectContaining({p_message:"[Form: cake] Cake inquiry\nCake size: 1kg"}));
  rpcMock.mockClear();
  expect((await POST(request({...payload,answers:{size:"2kg"}}),context)).status).toBe(400);
  expect((await POST(request({...payload,formId:"unknown"}),context)).status).toBe(404);
  expect((await POST(request({...payload,phone:""}),context)).status).toBe(400);
  expect(rpcMock).not.toHaveBeenCalled();
});
