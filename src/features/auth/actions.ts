"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getAppOrigin } from "@/server/auth/app-url";
import { getSafeNextPath } from "@/server/auth/safe-next-path";

export type AuthFormState = { error?: string; success?: string };
const genericAuthError = "Incorrect email or password.";

function safeNextPath(value: FormDataEntryValue | null): string {
  return getSafeNextPath(typeof value === "string" ? value : null, "https://bringmyweb.invalid");
}
function readCredentials(formData: FormData) {
  const emailValue = formData.get("email");
  const passwordValue = formData.get("password");
  if (typeof emailValue !== "string" || typeof passwordValue !== "string") return null;
  const email = emailValue.trim().toLowerCase();
  const password = passwordValue;
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length === 0 || password.length > 128) return null;
  return { email, password };
}
function readEmail(formData: FormData): string | null {
  const value = formData.get("email");
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}
function authServiceMessage(status?: number) {
  if (status === 429) return "Too many attempts. Wait a little while, then try again.";
  if (status === 0) return "We couldn't reach the sign-in service. Check your internet connection and try again.";
  return "Sign-in is temporarily unavailable. Please try again shortly.";
}

export async function signInAction(_previousState: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const credentials = readCredentials(formData);
  if (!credentials) return { error: "Enter a valid email address and password." };
  const captchaValue = formData.get("captchaToken");
  const captchaToken = typeof captchaValue === "string" ? captchaValue.trim() : "";
  const captchaEnabled = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim());
  if (captchaEnabled && (!captchaToken || captchaToken.length > 4096)) return { error: "Complete the security check before signing in." };
  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithPassword({ ...credentials, ...(captchaToken ? { options: { captchaToken } } : {}) });
    if (error) {
      if (error.code === "invalid_credentials" || error.message.toLowerCase().includes("invalid login credentials")) return { error: genericAuthError };
      if (error.status === 429 || error.status === 0 || (error.status ?? 0) >= 500) return { error: authServiceMessage(error.status) };
      return { error: "We couldn't sign you in. Check your details and try again." };
    }
  } catch {
    return { error: authServiceMessage(0) };
  }
  redirect(safeNextPath(formData.get("next")));
}

export async function signInWithGoogleAction(_previousState: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const nextPath = safeNextPath(formData.get("next"));
  let authorizationUrl: string;
  try {
    const supabase = await createClient();
    const redirectTo = new URL("/auth/callback?next=" + encodeURIComponent(nextPath), getAppOrigin()).toString();
    const { data, error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo, queryParams: { prompt: "select_account" } } });
    if (error || !data.url) {
      if (error?.status === 429) return { error: "Too many sign-in attempts. Wait a little while and try again." };
      if (error?.status === 0 || (error?.status ?? 0) >= 500) return { error: "Google sign-in is temporarily unavailable. Check your connection and try again." };
      return { error: "We couldn't start Google sign-in. Please try again." };
    }
    authorizationUrl = data.url;
  } catch {
    return { error: "We couldn't reach Google sign-in. Check your connection and try again." };
  }
  redirect(authorizationUrl);
}

export async function requestPasswordResetAction(_previousState: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const email = readEmail(formData);
  if (!email) return { error: "Enter a valid email address." };
  const captchaValue = formData.get("captchaToken");
  const captchaToken = typeof captchaValue === "string" ? captchaValue.trim() : "";
  const captchaEnabled = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim());
  if (captchaEnabled && (!captchaToken || captchaToken.length > 4096)) return { error: "Complete the security check before requesting a reset link." };
  const nextPath = safeNextPath(formData.get("next"));
  try {
    const supabase = await createClient();
    const callback = new URL("/auth/callback", getAppOrigin());
    callback.searchParams.set("next", "/update-password");
    callback.searchParams.set("returnTo", nextPath);
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: callback.toString(), ...(captchaToken ? { captchaToken } : {}) });
    if (error) {
      if (error.status === 429) return { error: "Too many reset requests. Wait before requesting another email." };
      if (error.status === 0 || (error.status ?? 0) >= 500) return { error: "The email service is temporarily unavailable. Check your connection and try again." };
      return { error: "We couldn't send the reset email right now. Please try again shortly." };
    }
  } catch {
    return { error: "We couldn't reach the email service. Check your connection and try again." };
  }
  return { success: "If an account exists for that email, a password-reset link is on its way." };
}

export async function updatePasswordAction(_previousState: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const password = formData.get("password");
  const confirmation = formData.get("confirmPassword");
  if (typeof password !== "string" || password.length < 12 || password.length > 128) return { error: "Your password must contain between 12 and 128 characters." };
  if (typeof confirmation !== "string" || confirmation !== password) return { error: "The passwords don't match." };
  try {
    const supabase = await createClient();
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError) {
      if (userError.status === 0 || (userError.status ?? 0) >= 500) return { error: "The password service is temporarily unavailable. Please try again." };
      return { error: "Your reset session has expired. Request a new password-reset link." };
    }
    if (!user) return { error: "Your reset session has expired. Request a new password-reset link." };
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      if (error.code === "same_password") return { error: "Choose a password that's different from your current password." };
      if (error.code === "weak_password") return { error: "Choose a stronger password that meets your account's password requirements." };
      if (error.status === 0 || (error.status ?? 0) >= 500) return { error: "The password service is temporarily unavailable. Please try again." };
      return { error: "We couldn't update your password. Check the requirements and try again." };
    }
  } catch {
    return { error: "We couldn't reach the password service. Check your connection and try again." };
  }
  const destination = new URL(safeNextPath(formData.get("next")), getAppOrigin());
  destination.searchParams.set("password-updated", "1");
  redirect(destination.pathname + destination.search + destination.hash);
}

export async function resendSignupConfirmationAction(_previousState: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const email = readEmail(formData);
  const nextPath = safeNextPath(formData.get("next"));
  if (!email) return { error: "Enter a valid email address." };
  const captchaValue = formData.get("captchaToken");
  const captchaToken = typeof captchaValue === "string" ? captchaValue.trim() : "";
  const captchaEnabled = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim());
  if (captchaEnabled && (!captchaToken || captchaToken.length > 4096)) return { error: "Complete the security check before requesting another confirmation email." };
  try {
    const supabase = await createClient();
    const emailRedirectTo = new URL("/auth/callback?next=" + encodeURIComponent(nextPath), getAppOrigin()).toString();
    const { error } = await supabase.auth.resend({ type: "signup", email, options: { emailRedirectTo, ...(captchaToken ? { captchaToken } : {}) } });
    if (error) {
      if (error.status === 429) return { error: "Too many requests. Wait a little while before requesting another confirmation email." };
      return { error: "We couldn't resend the confirmation email right now. Please try again shortly." };
    }
  } catch {
    return { error: "We couldn't reach the email service. Check your connection and try again." };
  }
  return { success: "If this address has a pending confirmation, a new email has been sent. Check your inbox and spam folder." };
}

export async function updateProfileAction(_previousState: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const value = formData.get("displayName");
  if (typeof value !== "string") return { error: "Enter a valid display name." };
  const displayName = value.trim();
  if (displayName.length > 80) return { error: "Your display name must be 80 characters or fewer." };
  try {
    const supabase = await createClient();
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError || !auth.user) return { error: "Sign in again to update your profile." };
    const { data, error } = await supabase.from("profiles").upsert({ id: auth.user.id, display_name: displayName || null }, { onConflict: "id" }).select("id").maybeSingle();
    if (error || data?.id !== auth.user.id) return { error: "We couldn't save your profile right now. Please try again shortly." };
  } catch {
    return { error: "We couldn't save your profile right now. Please try again shortly." };
  }
  return { success: "Your profile has been updated." };
}

export async function signOutAction(): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut();
  if (error) throw new Error("We couldn't sign you out. Please try again.");
  redirect("/login");
}
