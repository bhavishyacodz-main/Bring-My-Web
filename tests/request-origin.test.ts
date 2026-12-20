import { describe, expect, it } from "vitest";
import { isSameOriginRequest } from "@/lib/security/request-origin";

describe("cookie-authenticated mutation origin guard", () => {
  const url = "https://bringmyweb.example/api/sites";

  it("accepts a canonical same-origin browser request", () => {
    const request = new Request(url, { method: "POST", headers: { origin: "https://bringmyweb.example" } });
    expect(isSameOriginRequest(request)).toBe(true);
  });

  it("rejects a cross-origin request", () => {
    const request = new Request(url, { method: "POST", headers: { origin: "https://attacker.example" } });
    expect(isSameOriginRequest(request)).toBe(false);
  });

  it("rejects a missing or opaque origin", () => {
    expect(isSameOriginRequest(new Request(url, { method: "POST" }))).toBe(false);
    const opaque = new Request(url, { method: "POST", headers: { origin: "null" } });
    expect(isSameOriginRequest(opaque)).toBe(false);
  });

  it("rejects origin values containing a path or credentials", () => {
    const withPath = new Request(url, { method: "POST", headers: { origin: "https://bringmyweb.example/path" } });
    const withCredentials = new Request(url, { method: "POST", headers: { origin: "https://user@bringmyweb.example" } });
    expect(isSameOriginRequest(withPath)).toBe(false);
    expect(isSameOriginRequest(withCredentials)).toBe(false);
  });

  it("compares scheme and port as part of the origin", () => {
    const wrongScheme = new Request(url, { method: "POST", headers: { origin: "http://bringmyweb.example" } });
    const wrongPort = new Request("https://bringmyweb.example:8443/api/sites", {
      method: "POST",
      headers: { origin: "https://bringmyweb.example" },
    });
    expect(isSameOriginRequest(wrongScheme)).toBe(false);
    expect(isSameOriginRequest(wrongPort)).toBe(false);
  });
});
