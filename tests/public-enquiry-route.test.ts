import { beforeEach, describe, expect, it, vi } from "vitest";

const { rpcMock, createPublicClientMock } = vi.hoisted(() => ({
  rpcMock: vi.fn(),
  createPublicClientMock: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/server/sites/public-supabase-client", () => ({
  createPublicSupabaseClient: createPublicClientMock,
}));

import { POST } from "@/app/api/public/sites/[siteId]/enquiries/route";

const siteId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const validPayload = {
  name: "Student Name",
  email: "student@example.invalid",
  phone: "",
  message: "Please send course details.",
  consent: true,
  website: "",
};

function request(payload: unknown, origin = "https://bringmyweb.test") {
  return new Request("https://bringmyweb.test/api/public/sites/" + siteId + "/enquiries", {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("APP_URL", "https://bringmyweb.test");
  rpcMock.mockResolvedValue({ data: true, error: null });
  createPublicClientMock.mockReturnValue({ rpc: rpcMock });
});

describe("public SkillBridge enquiry route", () => {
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
    });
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

  it("maps the explicit rolling enquiry quota error to HTTP 429", async () => {
    rpcMock.mockResolvedValue({ data: null, error: { code: "P0001", message: "SITE_ENQUIRY_LIMIT_EXCEEDED" } });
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
