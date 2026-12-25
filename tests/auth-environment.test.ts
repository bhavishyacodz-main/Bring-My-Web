import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { getAppOrigin } from "@/server/auth/app-url";
import { getSupabasePublicEnvironment } from "@/lib/supabase/env";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("application redirect origin configuration", () => {
  it.each([
    "https://bringmyweb.example",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://[::1]:3000",
  ])("accepts a secure or loopback origin: %s", (value) => {
    vi.stubEnv("APP_URL", value);
    expect(getAppOrigin()).toBe(new URL(value).origin);
  });

  it("uses Render's external service URL when APP_URL is not configured", () => {
    vi.stubEnv("APP_URL", "");
    vi.stubEnv("RENDER_EXTERNAL_URL", "https://bring-my-web.onrender.com");
    expect(getAppOrigin()).toBe("https://bring-my-web.onrender.com");
  });

  it("uses localhost for development when no explicit origin is configured", () => {
    vi.stubEnv("APP_URL", "");
    vi.stubEnv("RENDER_EXTERNAL_URL", "");
    vi.stubEnv("NODE_ENV", "development");
    expect(getAppOrigin()).toBe("http://localhost:3000");
  });

  it("prefers APP_URL over the hosting platform fallback", () => {
    vi.stubEnv("APP_URL", "https://www.bringmyweb.com");
    vi.stubEnv("RENDER_EXTERNAL_URL", "https://bring-my-web.onrender.com");
    expect(getAppOrigin()).toBe("https://www.bringmyweb.com");
  });

  it.each([
    "ftp://localhost:3000",
    "http://bringmyweb.example",
    "https://user:secret@bringmyweb.example",
    "https://bringmyweb.example/path",
    "https://bringmyweb.example/?next=https://attacker.example",
    "https://bringmyweb.example/#fragment",
  ])("rejects an unsafe redirect origin: %s", (value) => {
    vi.stubEnv("APP_URL", value);
    expect(() => getAppOrigin()).toThrow();
  });

  it("rejects an unsafe hosting fallback instead of using it for OAuth", () => {
    vi.stubEnv("APP_URL", "");
    vi.stubEnv("RENDER_EXTERNAL_URL", "http://bring-my-web.onrender.com");
    vi.stubEnv("NODE_ENV", "production");
    expect(() => getAppOrigin()).toThrow();
  });

  it("requires an explicit or hosting-provided origin in production", () => {
    vi.stubEnv("APP_URL", "");
    vi.stubEnv("RENDER_EXTERNAL_URL", "");
    vi.stubEnv("NODE_ENV", "production");
    expect(() => getAppOrigin()).toThrow();
  });
});

describe("public Supabase endpoint configuration", () => {
  it.each([
    "https://project.supabase.co",
    "http://localhost:54321",
    "http://127.0.0.1:54321",
    "http://[::1]:54321",
  ])("accepts HTTPS or a loopback HTTP endpoint: %s", (value) => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", value);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
    expect(getSupabasePublicEnvironment()).toEqual({
      url: new URL(value).origin,
      publishableKey: "sb_publishable_test",
    });
  });

  it.each([
    "ftp://localhost:54321",
    "http://project.supabase.co",
    "https://user:secret@project.supabase.co",
    "https://project.supabase.co/rest/v1",
    "https://project.supabase.co/?target=other",
    "https://project.supabase.co/#fragment",
  ])("rejects an unsafe Supabase endpoint: %s", (value) => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", value);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
    expect(() => getSupabasePublicEnvironment()).toThrow();
  });
});
