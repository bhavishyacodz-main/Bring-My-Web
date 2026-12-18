import type { Metadata } from "next";
import Link from "next/link";
import { AuthForm } from "@/features/auth/auth-form";

export const metadata: Metadata = {
  title: "Create account",
};

export default function SignupPage() {
  return (
    <main className="page-shell">
      <div className="auth-layout">
        <AuthForm mode="signup" />
        <Link className="back-link" href="/">Back to home</Link>
      </div>
    </main>
  );
}
