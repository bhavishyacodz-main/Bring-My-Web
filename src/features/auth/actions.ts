"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getAppOrigin } from "@/server/auth/app-url";
import { getSafeNextPath } from "@/server/auth/safe-next-path";

export type AuthFormState = {
  error?: string;
  success?: string;
};

const genericAuthError = "Incorrect email or password.";

function safeNextPath(value: FormDataEntryValue | null): string {
  return getSafeNextPath(typeof value === "string" ? value : null, "https://bringmyweb.invalid");
}

function readCredentials(formData: FormData) {
  const emailValue = formData.get("email");
  const passwordValue = formData.get("password");

  if (typeof emailValue !== "string" || typeof passwordValue !== "string") {
    return null;
  }

  const email = emailValue.trim().toLowerCase();
  const password = passwordValue;

  if (
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    password.length === 0 ||
    password.length > 128
  ) {
    return null;
  }

  return { email, password };
}

function readEmail(formData: FormData): string | null {
  const value = formData.get("email");
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

export async function signInAction(
  _previousState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const credentials = readCredentials(formData);
  if (!credentials) {
    return { error: genericAuthError };
  }

  const captchaValue = formData.get("captchaToken");
  const captchaToken = typeof captchaValue === "string" ? captchaValue.trim() : "";
  const captchaEnabled = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim());

  if (captchaEnabled && (!captchaToken || captchaToken.length > 4096)) {
    return { error: "Complete the security check before signing in." };
  }

  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithPassword({
      ...credentials,
      ...(captchaToken ? { options: { captchaToken } } : {}),
    });

    if (error) {
      if (error.code === "invalid_credentials" || error.message.toLowerCase().includes("invalid login credentials")) {
        return { error: genericAuthError };
      }
      return { error: "We couldn't sign you in right now. Please try again shortly." };
    }
  } catch {
    return { error: "We couldn't sign you in right now. Please try again shortly." };
  }

  redirect(safeNextPath(formData.get("next")));
}

export async function signInWithGoogleAction(
  _previousState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const nextPath = safeNextPath(formData.get("next"));
  let authorizationUrl: string | null = null;

  try {
    const supabase = await createClient();
    const redirectTo = new URL(
      "/auth/callback?next=" + encodeURIComponent(nextPath),
      getAppOrigin(),
    ).toString();
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo },
    });

    if (error || !data.url) {
      return { error: "Google sign-in is unavailable right now. Please try again shortly." };
    }
    authorizationUrl = data.url;
  } catch {
    return { error: "Google sign-in is unavailable right now. Please try again shortly." };
  }

  if (!authorizationUrl) {
    return { error: "Google sign-in is unavailable right now. Please try again shortly." };
  }
  redirect(authorizationUrl);
}

export async function requestPasswordResetAction(
  _previousState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const email = readEmail(formData);
  if (!email) return { error: "Enter a valid email address." };

  const captchaValue = formData.get("captchaToken");
  const captchaToken = typeof captchaValue === "string" ? captchaValue.trim() : "";
  const captchaEnabled = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim());
  if (captchaEnabled && (!captchaToken || captchaToken.length > 4096)) {
    return { error: "Complete the security check before requesting a reset link." };
  }

  try {
    const supabase = await createClient();
    const redirectTo = new URL(
      "/auth/callback?next=%2Fupdate-password",
      getAppOrigin(),
    ).toString();
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo,
      ...(captchaToken ? { captchaToken } : {}),
    });

    if (error) {
      return { error: "We couldn't send the reset email right now. Please try again shortly." };
    }
  } catch {
    return { error: "We couldn't send the reset email right now. Please try again shortly." };
  }

  return {
    success: "If an account exists for that email, a password-reset link is on its way. Check your inbox.",
  };
}

export async function updatePasswordAction(
  _previousState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const password = formData.get("password");
  const confirmation = formData.get("confirmPassword");

  if (
    typeof password !== "string" ||
    password.length < 12 ||
    password.length > 128 ||
    typeof confirmation !== "string" ||
    confirmation !== password
  ) {
    return { error: "Enter matching passwords with at least 12 characters." };
  }

  try {
    const supabase = await createClient();
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      return { error: "This reset link is invalid or expired. Request a new one." };
    }

    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      if (error.code === "same_password") {
        return { error: "Choose a new password that's different from your current password." };
      }
      if (error.code === "weak_password") {
        return { error: "Choose a stronger password that meets your account's password requirements." };
      }
      return { error: "We couldn't update your password right now. Please try again shortly." };
    }
  } catch {
    return { error: "We couldn't update your password. Request a new reset link and try again." };
  }

  redirect("/login?message=password-updated");
}

export async function resendSignupConfirmationAction(
  _previousState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const email = readEmail(formData);
  const nextPath = safeNextPath(formData.get("next"));
  if (!email) return { error: "Enter a valid email address." };

  const captchaValue = formData.get("captchaToken");
  const captchaToken = typeof captchaValue === "string" ? captchaValue.trim() : "";
  const captchaEnabled = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim());
  if (captchaEnabled && (!captchaToken || captchaToken.length > 4096)) {
    return { error: "Complete the security check before requesting another confirmation email." };
  }

  try {
    const supabase = await createClient();
    const emailRedirectTo = new URL(
      "/auth/callback?next=" + encodeURIComponent(nextPath),
      getAppOrigin(),
    ).toString();
    const { error } = await supabase.auth.resend({
      type: "signup",
      email,
      options: {
        emailRedirectTo,
        ...(captchaToken ? { captchaToken } : {}),
      },
    });
    if (error) {
      return { error: "We couldn't resend the confirmation email right now. Please try again shortly." };
    }
  } catch {
    return { error: "We couldn't resend the confirmation email right now. Please try again shortly." };
  }

  return {
    success: "If this address has a pending confirmation, a new email has been sent. Check your inbox and spam folder.",
  };
}

export async function updateProfileAction(
  _previousState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const value = formData.get("displayName");
  if (typeof value !== "string") return { error: "Enter a valid display name." };
  const displayName = value.trim();
  if (displayName.length > 80) {
    return { error: "Your display name must be 80 characters or fewer." };
  }

  try {
    const supabase = await createClient();
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError || !auth.user) return { error: "Sign in again to update your profile." };

    const { data, error } = await supabase
      .from("profiles")
      .upsert({ id: auth.user.id, display_name: displayName || null }, { onConflict: "id" })
      .select("id")
      .maybeSingle();
    if (error || data?.id !== auth.user.id) {
      return { error: "We couldn't save your profile right now. Please try again shortly." };
    }
  } catch {
    return { error: "We couldn't save your profile right now. Please try again shortly." };
  }

  return { success: "Your profile has been updated." };
}

export async function signOutAction(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
