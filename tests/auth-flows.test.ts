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

import {
  requestPasswordResetAction,
  resendSignupConfirmationAction,
  updateProfileAction,
  signInAction,
  signInWithGoogleAction,
  signOutAction,
  updatePasswordAction,
} from "../src/features/auth/actions";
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

function resetCredentials(overrides: Record<string, string> = {}): FormData {
  const data = new FormData();
  data.set("email", "  TEST@EXAMPLE.COM ");
  for (const [key, value] of Object.entries(overrides)) data.set(key, value);
  return data;
}

function newPassword(overrides: Record<string, string> = {}): FormData {
  const data = new FormData();
  data.set("password", "a sufficiently long new password");
  data.set("confirmPassword", "a sufficiently long new password");
  for (const [key, value] of Object.entries(overrides)) data.set(key, value);
  return data;
}

type AuthOverrides = Partial<{
  signInWithPassword: ReturnType<typeof vi.fn>;
  signInWithOAuth: ReturnType<typeof vi.fn>;
  signOut: ReturnType<typeof vi.fn>;
  resetPasswordForEmail: ReturnType<typeof vi.fn>;
  updateUser: ReturnType<typeof vi.fn>;
  resend: ReturnType<typeof vi.fn>;
  exchangeCodeForSession: ReturnType<typeof vi.fn>;
  getUser: ReturnType<typeof vi.fn>;
}>;

function authClient(overrides: AuthOverrides = {}) {
  return {
    auth: {
      signInWithPassword: vi.fn().mockResolvedValue({ error: null }),
      signInWithOAuth: vi.fn().mockResolvedValue({ data: { url: "https://accounts.google.com/oauth" }, error: null }),
      signOut: vi.fn().mockResolvedValue({ error: null }),
      resetPasswordForEmail: vi.fn().mockResolvedValue({ error: null }),
      updateUser: vi.fn().mockResolvedValue({ error: null }),
      resend: vi.fn().mockResolvedValue({ error: null }),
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
  delete process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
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

  it("rejects control characters in sign-in return paths", async () => {
    createClientMock.mockResolvedValue(authClient());
    await expect(signInAction({}, credentials({ next: "/dashboard/" + String.fromCharCode(9) + "settings" })))
      .rejects.toThrow("REDIRECT:/dashboard");
  });

  it("returns the clear generic message for Supabase invalid credentials", async () => {
    const client = authClient({
      signInWithPassword: vi.fn().mockResolvedValue({
        error: { code: "invalid_credentials", message: "Invalid login credentials" },
      }),
    });
    createClientMock.mockResolvedValue(client);

    await expect(signInAction({}, credentials())).resolves.toEqual({
      error: "Incorrect email or password.",
    });
  });

  it("does not expose provider details when sign-in infrastructure throws", async () => {
    createClientMock.mockRejectedValue(new Error("network details must not reach the user"));

    await expect(signInAction({}, credentials())).resolves.toEqual({
      error: "We couldn't sign you in right now. Please try again shortly.",
    });
  });

  it("requires a Turnstile token when CAPTCHA is configured", async () => {
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = "test-site-key";
    const client = authClient();
    createClientMock.mockResolvedValue(client);

    await expect(signInAction({}, credentials())).resolves.toEqual({
      error: "Complete the security check before signing in.",
    });
    expect(client.auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it("forwards a verified Turnstile token to Supabase Auth", async () => {
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = "test-site-key";
    const client = authClient();
    createClientMock.mockResolvedValue(client);

    await expect(signInAction({}, credentials({ captchaToken: "verified-turnstile-token" })))
      .rejects.toThrow("REDIRECT:/dashboard");
    expect(client.auth.signInWithPassword).toHaveBeenCalledWith({
      email: "test@example.com",
      password: "correct horse battery staple",
      options: { captchaToken: "verified-turnstile-token" },
    });
  });

  it("rejects malformed credentials before calling Supabase", async () => {
    createClientMock.mockResolvedValue(authClient());

    await expect(signInAction({}, credentials({ email: "not-an-email" }))).resolves.toHaveProperty("error");
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("starts Google OAuth with the canonical callback and safe return path", async () => {
    const client = authClient();
    createClientMock.mockResolvedValue(client);

    await expect(
      signInWithGoogleAction({}, credentials({ next: "/dashboard/sites?tab=drafts" })),
    ).rejects.toThrow("REDIRECT:https://accounts.google.com/oauth");
    expect(client.auth.signInWithOAuth).toHaveBeenCalledWith({
      provider: "google",
      options: {
        redirectTo: "http://localhost:3000/auth/callback?next=%2Fdashboard%2Fsites%3Ftab%3Ddrafts",
      },
    });
  });

  it("opens Google's account chooser when switching to owner access", async () => {
    const client = authClient();
    createClientMock.mockResolvedValue(client);
    await expect(signInWithGoogleAction({}, credentials({ next: "/dashboard/owner", switch: "1" })))
      .rejects.toThrow("REDIRECT:https://accounts.google.com/oauth");
    expect(client.auth.signInWithOAuth).toHaveBeenCalledWith({
      provider: "google",
      options: {
        redirectTo: "http://localhost:3000/auth/callback?next=%2Fdashboard%2Fowner",
        queryParams: { prompt: "select_account" },
      },
    });
  });

  it("returns a generic message when Google OAuth cannot be initialized", async () => {
    const client = authClient({
      signInWithOAuth: vi.fn().mockResolvedValue({ data: { url: null }, error: new Error("provider details") }),
    });
    createClientMock.mockResolvedValue(client);

    await expect(signInWithGoogleAction({}, credentials())).resolves.toEqual({
      error: "Google sign-in is unavailable right now. Please try again shortly.",
    });
  });

  it("does not export a public email/password signup action", async () => {
    const actions = await import("../src/features/auth/actions");
    expect(actions).not.toHaveProperty("signUpAction");
  });

  it("preserves a safe requested destination when resending signup confirmation", async () => {
    const client = authClient();
    createClientMock.mockResolvedValue(client);
    await expect(resendSignupConfirmationAction({}, resetCredentials({ next: "/dashboard/sites?tab=drafts" }))).resolves.toHaveProperty("success");
    expect(client.auth.resend).toHaveBeenCalledWith({
      type: "signup",
      email: "test@example.com",
      options: { emailRedirectTo: "http://localhost:3000/auth/callback?next=%2Fdashboard%2Fsites%3Ftab%3Ddrafts" },
    });
  });

  it("replaces an unsafe resend destination with dashboard", async () => {
    const client = authClient();
    createClientMock.mockResolvedValue(client);
    await resendSignupConfirmationAction({}, resetCredentials({ next: "//evil.example/path" }));
    expect(client.auth.resend).toHaveBeenCalledWith(expect.objectContaining({
      options: { emailRedirectTo: "http://localhost:3000/auth/callback?next=%2Fdashboard" },
    }));
  });

  it("resends signup confirmation using the canonical callback without disclosing account state", async () => {
    const client = authClient();
    createClientMock.mockResolvedValue(client);

    await expect(resendSignupConfirmationAction({}, resetCredentials())).resolves.toEqual({
      success: "If this address has a pending confirmation, a new email has been sent. Check your inbox and spam folder.",
    });
    expect(client.auth.resend).toHaveBeenCalledWith({
      type: "signup",
      email: "test@example.com",
      options: { emailRedirectTo: "http://localhost:3000/auth/callback?next=%2Fdashboard" },
    });
  });

  it("forwards Turnstile verification when resending a legacy confirmation", async () => {
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = "test-site-key";
    const client = authClient();
    createClientMock.mockResolvedValue(client);

    await expect(resendSignupConfirmationAction({}, resetCredentials({ captchaToken: "verified-resend-token" })))
      .resolves.toHaveProperty("success");
    expect(client.auth.resend).toHaveBeenCalledWith({
      type: "signup",
      email: "test@example.com",
      options: {
        emailRedirectTo: "http://localhost:3000/auth/callback?next=%2Fdashboard",
        captchaToken: "verified-resend-token",
      },
    });
  });

  it("rejects malformed resend addresses before contacting Supabase", async () => {
    createClientMock.mockResolvedValue(authClient());
    await expect(resendSignupConfirmationAction({}, resetCredentials({ email: "bad" }))).resolves.toEqual({
      error: "Enter a valid email address.",
    });
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("updates only the authenticated user's display name and supports clearing it", async () => {
    const maybeSingle = vi.fn().mockResolvedValue({ data: { id: "synthetic-user" }, error: null });
    const select = vi.fn().mockReturnValue({ maybeSingle });
    const upsert = vi.fn().mockReturnValue({ select });
    const client = {
      ...authClient(),
      from: vi.fn().mockReturnValue({ upsert }),
    };
    createClientMock.mockResolvedValue(client);
    const form = new FormData();
    form.set("displayName", "  Studio Owner  ");

    await expect(updateProfileAction({}, form)).resolves.toEqual({
      success: "Your profile has been updated.",
    });
    expect(client.from).toHaveBeenCalledWith("profiles");
    expect(upsert).toHaveBeenCalledWith(
      { id: "synthetic-user", display_name: "Studio Owner" },
      { onConflict: "id" },
    );

    const clearForm = new FormData();
    clearForm.set("displayName", "   ");
    await expect(updateProfileAction({}, clearForm)).resolves.toEqual({
      success: "Your profile has been updated.",
    });
    expect(upsert).toHaveBeenLastCalledWith(
      { id: "synthetic-user", display_name: null },
      { onConflict: "id" },
    );
  });

  it("rejects overlong profile names without writing to the database", async () => {
    const from = vi.fn();
    createClientMock.mockResolvedValue({ ...authClient(), from });
    const form = new FormData();
    form.set("displayName", "x".repeat(81));
    await expect(updateProfileAction({}, form)).resolves.toEqual({
      error: "Your display name must be 80 characters or fewer.",
    });
    expect(createClientMock).not.toHaveBeenCalled();
    expect(from).not.toHaveBeenCalled();
  });

  it("signs out and returns to login", async () => {
    const client = authClient();
    createClientMock.mockResolvedValue(client);

    await expect(signOutAction()).rejects.toThrow("REDIRECT:/login");
    expect(client.auth.signOut).toHaveBeenCalledOnce();
  });
});

describe("password recovery Server Actions", () => {
  it("requests a reset with the canonical PKCE callback and generic confirmation", async () => {
    const client = authClient();
    createClientMock.mockResolvedValue(client);

    await expect(requestPasswordResetAction({}, resetCredentials())).resolves.toEqual({
      success: "If an account exists for that email, a password-reset link is on its way. Check your inbox.",
    });
    expect(client.auth.resetPasswordForEmail).toHaveBeenCalledWith("test@example.com", {
      redirectTo: "http://localhost:3000/auth/callback?next=%2Fupdate-password",
    });
  });

  it("requires Turnstile verification for password recovery when CAPTCHA is configured", async () => {
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = "test-site-key";
    const client = authClient();
    createClientMock.mockResolvedValue(client);

    await expect(requestPasswordResetAction({}, resetCredentials())).resolves.toEqual({
      error: "Complete the security check before requesting a reset link.",
    });
    expect(client.auth.resetPasswordForEmail).not.toHaveBeenCalled();
  });

  it("forwards the Turnstile token to the password recovery endpoint", async () => {
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = "test-site-key";
    const client = authClient();
    createClientMock.mockResolvedValue(client);

    await expect(requestPasswordResetAction({}, resetCredentials({ captchaToken: "verified-reset-token" })))
      .resolves.toHaveProperty("success");
    expect(client.auth.resetPasswordForEmail).toHaveBeenCalledWith("test@example.com", {
      redirectTo: "http://localhost:3000/auth/callback?next=%2Fupdate-password",
      captchaToken: "verified-reset-token",
    });
  });

  it("rejects an invalid email before contacting Supabase", async () => {
    createClientMock.mockResolvedValue(authClient());

    await expect(
      requestPasswordResetAction({}, resetCredentials({ email: "invalid" })),
    ).resolves.toEqual({ error: "Enter a valid email address." });
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("does not reveal account existence when reset email delivery fails", async () => {
    const client = authClient({
      resetPasswordForEmail: vi.fn().mockResolvedValue({ error: new Error("provider detail") }),
    });
    createClientMock.mockResolvedValue(client);

    await expect(requestPasswordResetAction({}, resetCredentials())).resolves.toEqual({
      error: "We couldn't send the reset email right now. Please try again shortly.",
    });
  });

  it("requires a verified user session before updating a password", async () => {
    const client = authClient({
      getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: new Error("no session") }),
    });
    createClientMock.mockResolvedValue(client);

    await expect(updatePasswordAction({}, newPassword())).resolves.toEqual({
      error: "This reset link is invalid or expired. Request a new one.",
    });
    expect(client.auth.updateUser).not.toHaveBeenCalled();
  });

  it("rejects short or mismatched new passwords before contacting Supabase", async () => {
    createClientMock.mockResolvedValue(authClient());

    await expect(
      updatePasswordAction({}, newPassword({ password: "short", confirmPassword: "short" })),
    ).resolves.toHaveProperty("error");
    await expect(
      updatePasswordAction({}, newPassword({ confirmPassword: "different password" })),
    ).resolves.toHaveProperty("error");
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("explains when the requested password is the same as the current password", async () => {
    const client = authClient({
      updateUser: vi.fn().mockResolvedValue({
        error: { code: "same_password", message: "New password should be different from the old password." },
      }),
    });
    createClientMock.mockResolvedValue(client);

    await expect(updatePasswordAction({}, newPassword())).resolves.toEqual({
      error: "Choose a new password that's different from your current password.",
    });
    expect(client.auth.getUser).toHaveBeenCalledOnce();
    expect(client.auth.updateUser).toHaveBeenCalledOnce();
  });

  it("updates the password only after server-side user verification", async () => {
    const client = authClient();
    createClientMock.mockResolvedValue(client);

    await expect(updatePasswordAction({}, newPassword())).rejects.toThrow(
      "REDIRECT:/login?message=password-updated",
    );
    expect(client.auth.getUser).toHaveBeenCalledOnce();
    expect(client.auth.updateUser).toHaveBeenCalledWith({
      password: "a sufficiently long new password",
    });
  });
});

describe("PKCE callback Route Handler", () => {
  it("rejects a missing authorization code", async () => {
    const response = await authCallback(new NextRequest("http://localhost:3000/auth/callback"));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("http://localhost:3000/login?error=auth_callback_failed&next=%2Fdashboard");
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

    expect(response.headers.get("location")).toBe("http://localhost:3000/login?error=auth_callback_failed&next=%2Fdashboard");
  });

  it("preserves a validated return path when code exchange fails", async () => {
    createClientMock.mockResolvedValue(
      authClient({ exchangeCodeForSession: vi.fn().mockResolvedValue({ error: new Error("invalid code") }) }),
    );
    const response = await authCallback(
      new NextRequest("http://localhost:3000/auth/callback?code=invalid&next=%2Fdashboard%2Fsites%3Ftab%3Ddrafts"),
    );
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/login?error=auth_callback_failed&next=%2Fdashboard%2Fsites%3Ftab%3Ddrafts",
    );
  });

  it("rejects control characters in callback return paths", async () => {
    const response = await authCallback(
      new NextRequest("http://localhost:3000/auth/callback?code=invalid&next=%2Fdashboard%09settings"),
    );
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/login?error=auth_callback_failed&next=%2Fdashboard",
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
    expect(response.headers.get("location")).toBe("http://localhost:3000/login?error=auth_callback_failed&next=%2Fdashboard");
  });

  it("redirects safely when callback client initialization throws", async () => {
    createClientMock.mockRejectedValue(new Error("private configuration details"));

    const response = await authCallback(
      new NextRequest("http://localhost:3000/auth/callback?code=synthetic-code"),
    );

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("http://localhost:3000/login?error=auth_callback_failed&next=%2Fdashboard");
  });

  it.each(["//evil.example/path", "/\\\\evil.example/path"])(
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
    expect(response.headers.get("location")).toBe("http://localhost:3000/dashboard?tab=sites");
  });

  it("preserves the password-recovery destination through the callback", async () => {
    const client = authClient();
    createClientMock.mockResolvedValue(client);

    const response = await authCallback(
      new NextRequest(
        "http://localhost:3000/auth/callback?code=synthetic-code&next=%2Fupdate-password",
      ),
    );

    expect(client.auth.exchangeCodeForSession).toHaveBeenCalledWith("synthetic-code");
    expect(response.headers.get("location")).toBe("http://localhost:3000/update-password");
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
