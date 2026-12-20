"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getAppOrigin } from "@/server/auth/app-url";

export type AuthFormState = {
  error?: string;
};

const genericAuthError = "We couldn't complete that request. Check your details and try again.";

function safeNextPath(value: FormDataEntryValue | null): string {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//")) return "/dashboard";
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
      return { error: genericAuthError };
    }
  } catch {
    return { error: genericAuthError };
  }

  // Keep Next.js redirect outside the provider-error boundary.
  redirect(safeNextPath(formData.get("next")));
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
  try {
    const supabase = await createClient();
    const nextPath = safeNextPath(formData.get("next"));
    const emailRedirectTo = new URL(
      "/auth/callback?next=" + encodeURIComponent(nextPath),
      getAppOrigin(),
    ).toString();

    const { data, error } = await supabase.auth.signUp({
      ...credentials,
      options: { emailRedirectTo },
    });

    if (error) {
      // Keep signup responses generic to avoid disclosing whether an email exists.
      return { error: "We couldn't create the account. Check the details or try signing in." };
    }
    hasSession = Boolean(data.session);
  } catch {
    return { error: "We couldn't create the account. Check the details or try signing in." };
  }

  // Keep framework redirects outside the provider-error boundary.
  if (hasSession) {
    redirect(safeNextPath(formData.get("next")));
  }

  redirect("/login?message=check-email");
}

export async function signOutAction(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
