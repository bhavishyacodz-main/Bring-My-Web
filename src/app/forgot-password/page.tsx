import type { Metadata } from "next";
import Link from "next/link";
import { ForgotPasswordForm } from "@/features/auth/forgot-password-form";

export const metadata: Metadata = {
  title: "Reset password",
};

export default function ForgotPasswordPage() {
  return (
    <main className="page-shell">
      <div className="auth-layout">
        <ForgotPasswordForm />
        <Link className="back-link" href="/">Back to home</Link>
      </div>
    </main>
  );
}
