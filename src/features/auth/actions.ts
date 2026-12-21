"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getAppOrigin } from "@/server/auth/app-url";

export type AuthFormState = {
  error?: string;
  success?: string;
};

const genericAuthError = "Incorrect email or password.";

function safeNextPath(value: FormDataEntryValue | null): string {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return "/dashboard";
  return value;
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

  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithPassword(credentials);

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

export async function requestPasswordResetAction(
  _previousState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const email = readEmail(formData);
  if (!email) return { error: "Enter a valid email address." };

  try {
    const supabase = await createClient();
    const redirectTo = new URL(
      "/auth/callback?next=%2Fupdate-password",
      getAppOrigin(),
    ).toString();
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });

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

export async function signUpAction(
  _previousState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const credentials = readCredentials(formData);
  const confirmation = formData.get("confirmPassword");

  if (!credentials || typeof confirmation !== "string" || confirmation !== credentials.password) {
    return { error: "Enter a valid email and matching passwords." };
  }

  if (credentials.password.length < 12) {
    return { error: "Choose a password with at least 12 characters." };
  }

  let hasSession = false;
  const nextPath = safeNextPath(formData.get("next"));
  try {
    const supabase = await createClient();
    const emailRedirectTo = new URL(
      "/auth/callback?next=" + encodeURIComponent(nextPath),
      getAppOrigin(),
    ).toString();

    const { data, error } = await supabase.auth.signUp({
      ...credentials,
      options: { emailRedirectTo },
    });

    if (error) {
      return { error: "We couldn't create the account. Check the details or try signing in." };
    }
    hasSession = Boolean(data.session);
  } catch {
    return { error: "We couldn't create the account. Check the details or try signing in." };
  }

  if (hasSession) {
    redirect(safeNextPath(formData.get("next")));
  }

  redirect("/login?message=check-email&next=" + encodeURIComponent(nextPath));
}

export async function signOutAction(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
