import type { Metadata } from "next";
import { ForgotPasswordForm } from "@/features/auth/forgot-password-form";
import { getSafeNextPath } from "@/server/auth/safe-next-path";

export const metadata: Metadata = { title: "Reset password" };

export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<{ email?: string; next?: string }> }) {
  const { email, next } = await searchParams;
  const nextPath = getSafeNextPath(typeof next === "string" ? next : null, "https://bringmyweb.invalid");
  const defaultEmail = typeof email === "string" && email.length <= 254 ? email : "";
  return (
    <main className="page-shell">
      <div className="auth-layout">
        <ForgotPasswordForm defaultEmail={defaultEmail} nextPath={nextPath} />
      </div>
    </main>
  );
}
