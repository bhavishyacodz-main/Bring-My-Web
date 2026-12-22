import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AuthForm } from "@/features/auth/auth-form";

export const metadata: Metadata = {
  title: "Create account",
};

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const nextPath = typeof next === "string" && next.startsWith("/") && !next.startsWith("//") && !next.includes("\\") && !/[\r\n]/.test(next) ? next : "/dashboard";
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (user) redirect(nextPath);

  const backHref = nextPath.startsWith("/templates") ? nextPath : "/";
  const backLabel = nextPath.startsWith("/templates") ? "Back to template selection" : "Back to home";
  return (
    <main className="page-shell">
      <div className="auth-layout">
        <AuthForm mode="signup" nextPath={nextPath} />
        <Link className="back-link" href={backHref}>{backLabel}</Link>
      </div>
    </main>
  );
}
