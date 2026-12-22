import type { Metadata } from "next";
import Link from "next/link";
import { ForgotPasswordForm } from "@/features/auth/forgot-password-form";

export const metadata: Metadata = {
  title: "Reset password",
};

export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<{ email?: string }> }) {
  const params = await searchParams;
  const defaultEmail = typeof params.email === "string" ? params.email.slice(0, 254) : "";
  return (
    <main className="page-shell">
      <div className="auth-layout">
        <ForgotPasswordForm defaultEmail={defaultEmail} />
        <Link className="back-link" href="/">Back to home</Link>
      </div>
    </main>
  );
}
