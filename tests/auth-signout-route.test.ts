import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { sameOriginMock } = vi.hoisted(() => ({ sameOriginMock: vi.fn() }));
vi.mock("@/lib/security/request-origin", () => ({ isSameOriginRequest: sameOriginMock }));

import { POST } from "@/app/api/auth/signout/route";

describe("POST /api/auth/signout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sameOriginMock.mockReturnValue(true);
  });

  it("clears the current browser's chunked Supabase session cookies without calling Auth", async () => {
    const request = new NextRequest("https://app.example.com/api/auth/signout", {
      method: "POST",
      headers: {
        origin: "https://app.example.com",
        cookie: "sb-project-auth-token=token; sb-project-auth-token.0=chunk; unrelated=keep",
      },
    });

    const response = await POST(request);

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.cookies.getAll().map((cookie) => cookie.name)).toEqual([
      "sb-project-auth-token",
      "sb-project-auth-token.0",
    ]);
    expect(response.cookies.getAll().every((cookie) => cookie.maxAge === 0)).toBe(true);
  });

  it("rejects requests that fail the same-origin check", async () => {
    sameOriginMock.mockReturnValue(false);
    const request = new NextRequest("https://app.example.com/api/auth/signout", {
      method: "POST",
      headers: { origin: "https://attacker.example" },
    });

    const response = await POST(request);

    expect(response.status).toBe(403);
    expect(response.cookies.getAll()).toHaveLength(0);
  });
});
