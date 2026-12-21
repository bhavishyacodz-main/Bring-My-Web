import type { Metadata } from "next";
import Link from "next/link";
import { AuthForm } from "@/features/auth/auth-form";

export const metadata: Metadata = {
  title: "Create account",
};

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const nextPath = typeof next === "string" && next.startsWith("/") && !next.startsWith("//") && !next.includes("\\") ? next : "/dashboard";
  return (
    <main className="page-shell">
      <div className="auth-layout">
        <AuthForm mode="signup" nextPath={nextPath} />
        <Link className="back-link" href="/">Back to home</Link>
      </div>
    </main>
  );
}
