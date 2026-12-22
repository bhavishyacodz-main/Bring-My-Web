import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => vi.unstubAllEnvs());
import { isSameOriginRequest } from "@/lib/security/request-origin";

describe("cookie-authenticated mutation origin guard", () => {
  const url = "https://bringmyweb.example/api/sites";

  it("accepts a canonical same-origin browser request", () => {
    const request = new Request(url, { method: "POST", headers: { origin: "https://bringmyweb.example" } });
    expect(isSameOriginRequest(request, "https://bringmyweb.example")).toBe(true);
  });

  it("accepts the configured application origin when a dev server or proxy rewrites the request host", () => {
    const request = new Request("http://0.0.0.0:3000/api/sites", {
      method: "POST",
      headers: { origin: "http://localhost:3000" },
    });
    expect(isSameOriginRequest(request, "http://localhost:3000")).toBe(true);
  });

  it("accepts the Render platform origin when APP_URL is not configured", () => {
    vi.stubEnv("APP_URL", "");
    vi.stubEnv("RENDER_EXTERNAL_URL", "https://bringmyweb-unified-staging.onrender.com");
    const request = new Request("http://bringmyweb-unified-staging:10000/api/sites", {
      method: "POST",
      headers: { origin: "https://bringmyweb-unified-staging.onrender.com" },
    });
    expect(isSameOriginRequest(request)).toBe(true);
  });

  it("rejects a cross-origin request when using the Render platform origin", () => {
    vi.stubEnv("APP_URL", "");
    vi.stubEnv("RENDER_EXTERNAL_URL", "https://bringmyweb-unified-staging.onrender.com");
    const request = new Request("https://attacker.example/api/sites", {
      method: "POST",
      headers: { origin: "https://attacker.example" },
    });
    expect(isSameOriginRequest(request)).toBe(false);
  });

  it("accepts localhost:3001 during local development even when APP_URL names production", () => {
    vi.stubEnv("NODE_ENV", "development");
    const request = new Request("http://localhost:3001/api/sites", {
      method: "PUT",
      headers: { origin: "http://localhost:3001" },
    });
    expect(isSameOriginRequest(request, "https://bringmyweb.example")).toBe(true);
  });

  it("accepts equivalent localhost and IPv4 loopback hosts on the same local port", () => {
    vi.stubEnv("NODE_ENV", "development");
    const request = new Request("http://localhost:3001/api/sites", {
      method: "PUT",
      headers: { origin: "http://127.0.0.1:3001" },
    });
    expect(isSameOriginRequest(request, "https://bringmyweb.example")).toBe(true);
  });

  it("accepts localhost browser origin when the dev server exposes its wildcard bind host", () => {
    vi.stubEnv("NODE_ENV", "development");
    const request = new Request("http://0.0.0.0:3001/api/sites", {
      method: "PUT",
      headers: { origin: "http://localhost:3001" },
    });
    expect(isSameOriginRequest(request, "https://bringmyweb.example")).toBe(true);
  });

  it("rejects a different local port even when both hosts are loopback", () => {
    vi.stubEnv("NODE_ENV", "development");
    const request = new Request("http://localhost:3001/api/sites", {
      method: "PUT",
      headers: { origin: "http://127.0.0.1:3002" },
    });
    expect(isSameOriginRequest(request, "https://bringmyweb.example")).toBe(false);
  });

  it("does not allow a loopback origin to bypass the configured production origin", () => {
    const request = new Request("http://localhost:3001/api/sites", {
      method: "PUT",
      headers: { origin: "http://localhost:3001" },
    });
    vi.stubEnv("NODE_ENV", "production");
    try {
      expect(isSameOriginRequest(request, "https://bringmyweb.example")).toBe(false);
    } finally {
      vi.stubEnv("NODE_ENV", "test");
    }
  });

  it("rejects a cross-origin request even when the request URL uses that origin", () => {
    const request = new Request("https://attacker.example/api/sites", {
      method: "POST",
      headers: { origin: "https://attacker.example" },
    });
    expect(isSameOriginRequest(request, "https://bringmyweb.example")).toBe(false);
  });

  it("rejects a missing or opaque origin", () => {
    expect(isSameOriginRequest(new Request(url, { method: "POST" }), "https://bringmyweb.example")).toBe(false);
    const opaque = new Request(url, { method: "POST", headers: { origin: "null" } });
    expect(isSameOriginRequest(opaque, "https://bringmyweb.example")).toBe(false);
  });

  it("rejects origin values containing a path or credentials", () => {
    const withPath = new Request(url, { method: "POST", headers: { origin: "https://bringmyweb.example/path" } });
    const withCredentials = new Request(url, { method: "POST", headers: { origin: "https://user@bringmyweb.example" } });
    expect(isSameOriginRequest(withPath, "https://bringmyweb.example")).toBe(false);
    expect(isSameOriginRequest(withCredentials, "https://bringmyweb.example")).toBe(false);
  });

  it("compares scheme and port as part of the configured origin", () => {
    const wrongScheme = new Request(url, { method: "POST", headers: { origin: "http://bringmyweb.example" } });
    const wrongPort = new Request("https://bringmyweb.example:8443/api/sites", {
      method: "POST",
      headers: { origin: "https://bringmyweb.example" },
    });
    expect(isSameOriginRequest(wrongScheme, "https://bringmyweb.example")).toBe(false);
    expect(isSameOriginRequest(wrongPort, "https://bringmyweb.example:8443")).toBe(false);
  });

  it("fails closed when APP_URL is malformed or contains a path", () => {
    const request = new Request(url, {
      method: "POST",
      headers: { origin: "https://bringmyweb.example" },
    });
    expect(isSameOriginRequest(request, "not a URL")).toBe(false);
    expect(isSameOriginRequest(request, "https://bringmyweb.example/app")).toBe(false);
  });

  it("falls back to the request URL only when no canonical application URL is configured", () => {
    vi.stubEnv("APP_URL", "");
    vi.stubEnv("RENDER_EXTERNAL_URL", "");
    const request = new Request(url, {
      method: "POST",
      headers: { origin: "https://bringmyweb.example" },
    });
    expect(isSameOriginRequest(request, undefined)).toBe(true);
  });
});
