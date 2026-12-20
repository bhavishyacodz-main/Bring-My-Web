import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { createClientMock, redirectMock } = vi.hoisted(() => ({
  createClientMock: vi.fn(),
  redirectMock: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: createClientMock }));
vi.mock("next/navigation", () => ({ redirect: redirectMock }));
vi.mock("@/server/auth/app-url", () => ({
  getAppOrigin: () => "http://localhost:3000",
}));

import { signInAction, signOutAction, signUpAction } from "../src/features/auth/actions";
import { GET as authCallback } from "../src/app/auth/callback/route";
import { requireUser } from "../src/server/auth/require-user";

function redirectTo(path: string): never {
  throw new Error(`REDIRECT:${path}`);
}

function credentials(overrides: Record<string, string> = {}): FormData {
  const data = new FormData();
  data.set("email", "  TEST@EXAMPLE.COM ");
  data.set("password", "correct horse battery staple");
  data.set("confirmPassword", "correct horse battery staple");
  for (const [key, value] of Object.entries(overrides)) data.set(key, value);
  return data;
}

type AuthOverrides = Partial<{
  signInWithPassword: ReturnType<typeof vi.fn>;
  signUp: ReturnType<typeof vi.fn>;
  signOut: ReturnType<typeof vi.fn>;
  exchangeCodeForSession: ReturnType<typeof vi.fn>;
  getUser: ReturnType<typeof vi.fn>;
}>;

function authClient(overrides: AuthOverrides = {}) {
  return {
    auth: {
      signInWithPassword: vi.fn().mockResolvedValue({ error: null }),
      signUp: vi.fn().mockResolvedValue({
        data: { session: null },
        error: null,
      }),
      signOut: vi.fn().mockResolvedValue({ error: null }),
      exchangeCodeForSession: vi.fn().mockResolvedValue({ error: null }),
      getUser: vi.fn().mockResolvedValue({
        data: { user: { id: "synthetic-user", email: "test@example.com" } },
        error: null,
      }),
      ...overrides,
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  redirectMock.mockImplementation(redirectTo);
  process.env.APP_URL = "http://localhost:3000";
});

describe("email/password Server Actions", () => {
  it("normalizes email, signs in, and redirects to the protected dashboard", async () => {
    const client = authClient();
    createClientMock.mockResolvedValue(client);

    await expect(signInAction({}, credentials())).rejects.toThrow("REDIRECT:/dashboard");
    expect(client.auth.signInWithPassword).toHaveBeenCalledWith({
      email: "test@example.com",
      password: "correct horse battery staple",
    });
  });

  it("returns a generic error for invalid credentials", async () => {
    const client = authClient({
      signInWithPassword: vi.fn().mockResolvedValue({ error: new Error("invalid login") }),
    });
    createClientMock.mockResolvedValue(client);

    await expect(signInAction({}, credentials())).resolves.toEqual({
      error: "We couldn't complete that request. Check your details and try again.",
    });
  });

  it("returns a generic error when the sign-in provider throws", async () => {
    createClientMock.mockRejectedValue(new Error("network details must not reach the user"));

    await expect(signInAction({}, credentials())).resolves.toEqual({
      error: "We couldn't complete that request. Check your details and try again.",
    });
  });

  it("returns a generic error when signup infrastructure throws", async () => {
    createClientMock.mockRejectedValue(new Error("provider details must not reach the user"));

    await expect(signUpAction({}, credentials())).resolves.toEqual({
      error: "We couldn't create the account. Check the details or try signing in.",
    });
  });

  it("rejects malformed credentials before calling Supabase", async () => {
    createClientMock.mockResolvedValue(authClient());

    await expect(signInAction({}, credentials({ email: "not-an-email" }))).resolves.toHaveProperty("error");
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("creates an account with a canonical confirmation callback and generic confirmation message", async () => {
    const client = authClient();
    createClientMock.mockResolvedValue(client);

    await expect(signUpAction({}, credentials())).rejects.toThrow("REDIRECT:/login?message=check-email");
    expect(client.auth.signUp).toHaveBeenCalledWith({
      email: "test@example.com",
      password: "correct horse battery staple",
      options: { emailRedirectTo: "http://localhost:3000/auth/callback?next=%2Fdashboard" },
    });
  });

  it("redirects directly to dashboard when signup returns an immediate session", async () => {
    const client = authClient({
      signUp: vi.fn().mockResolvedValue({
        data: { session: { access_token: "synthetic-token" } },
        error: null,
      }),
    });
    createClientMock.mockResolvedValue(client);

    await expect(signUpAction({}, credentials())).rejects.toThrow("REDIRECT:/dashboard");
  });

  it("does not disclose account-existence details on signup errors", async () => {
    const client = authClient({
      signUp: vi.fn().mockResolvedValue({
        data: { session: null },
        error: new Error("email already registered"),
      }),
    });
    createClientMock.mockResolvedValue(client);

    await expect(signUpAction({}, credentials())).resolves.toEqual({
      error: "We couldn't create the account. Check the details or try signing in.",
    });
  });

  it("rejects mismatched signup passwords before calling Supabase", async () => {
    createClientMock.mockResolvedValue(authClient());

    await expect(
      signUpAction({}, credentials({ confirmPassword: "different password" })),
    ).resolves.toHaveProperty("error");
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("signs out and returns to login", async () => {
    const client = authClient();
    createClientMock.mockResolvedValue(client);

    await expect(signOutAction()).rejects.toThrow("REDIRECT:/login");
    expect(client.auth.signOut).toHaveBeenCalledOnce();
  });
});

describe("PKCE callback Route Handler", () => {
  it("rejects a missing authorization code", async () => {
    const response = await authCallback(
      new NextRequest("http://localhost:3000/auth/callback"),
    );

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/login?error=auth_callback_failed",
    );
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("rejects an invalid or expired authorization code", async () => {
    createClientMock.mockResolvedValue(
      authClient({
        exchangeCodeForSession: vi.fn().mockResolvedValue({ error: new Error("invalid code") }),
      }),
    );

    const response = await authCallback(
      new NextRequest("http://localhost:3000/auth/callback?code=invalid"),
    );

    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/login?error=auth_callback_failed",
    );
  });

  it("redirects safely when the PKCE provider throws unexpectedly", async () => {
    createClientMock.mockResolvedValue(
      authClient({
        exchangeCodeForSession: vi.fn().mockRejectedValue(
          new Error("provider internals must not escape the callback"),
        ),
      }),
    );

    const response = await authCallback(
      new NextRequest("http://localhost:3000/auth/callback?code=synthetic-code"),
    );

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/login?error=auth_callback_failed",
    );
  });

  it("redirects safely when callback client initialization throws", async () => {
    createClientMock.mockRejectedValue(new Error("private configuration details"));

    const response = await authCallback(
      new NextRequest("http://localhost:3000/auth/callback?code=synthetic-code"),
    );

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/login?error=auth_callback_failed",
    );
  });

  it.each(["//evil.example/path", "/\\evil.example/path"])(
    "replaces unsafe callback destination %s with dashboard",
    async (unsafeNext) => {
      createClientMock.mockResolvedValue(authClient());

      const response = await authCallback(
        new NextRequest(
          `http://localhost:3000/auth/callback?code=synthetic-code&next=${encodeURIComponent(unsafeNext)}`,
        ),
      );

      expect(response.headers.get("location")).toBe("http://localhost:3000/dashboard");
    },
  );

  it("accepts a safe local callback destination", async () => {
    const client = authClient();
    createClientMock.mockResolvedValue(client);

    const response = await authCallback(
      new NextRequest(
        "http://localhost:3000/auth/callback?code=synthetic-code&next=%2Fdashboard%3Ftab%3Dsites",
      ),
    );

    expect(client.auth.exchangeCodeForSession).toHaveBeenCalledWith("synthetic-code");
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/dashboard?tab=sites",
    );
  });
});

describe("protected server identity boundary", () => {
  it("returns the server-verified user", async () => {
    const client = authClient();
    createClientMock.mockResolvedValue(client);

    await expect(requireUser()).resolves.toMatchObject({
      id: "synthetic-user",
      email: "test@example.com",
    });
    expect(client.auth.getUser).toHaveBeenCalledOnce();
  });

  it("redirects when no authenticated user is returned", async () => {
    const client = authClient({
      getUser: vi.fn().mockResolvedValue({
        data: { user: null },
        error: new Error("no session"),
      }),
    });
    createClientMock.mockResolvedValue(client);

    await expect(requireUser()).rejects.toThrow("REDIRECT:/login");
  });
});
