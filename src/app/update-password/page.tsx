import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { UpdatePasswordForm } from "@/features/auth/update-password-form";
import { createClient } from "@/lib/supabase/server";
import { getSafeNextPath } from "@/server/auth/safe-next-path";

export const metadata: Metadata = { title: "Choose a new password" };

export default async function UpdatePasswordPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const nextPath = getSafeNextPath(typeof next === "string" ? next : null, "https://bringmyweb.invalid");
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) redirect("/login?message=reset-link-invalid");
  return (
    <main className="page-shell">
      <div className="auth-layout">
        <UpdatePasswordForm nextPath={nextPath} />
      </div>
    </main>
  );
}
