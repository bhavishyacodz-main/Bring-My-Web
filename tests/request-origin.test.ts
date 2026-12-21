import { describe, expect, it } from "vitest";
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

  it("falls back to the request URL only when APP_URL is not configured", () => {
    const request = new Request(url, {
      method: "POST",
      headers: { origin: "https://bringmyweb.example" },
    });
    expect(isSameOriginRequest(request, undefined)).toBe(true);
  });
});
