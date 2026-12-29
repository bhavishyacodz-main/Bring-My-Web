import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/server/auth/require-user";
import { isOwnerUserId } from "@/server/auth/require-owner";
import { getSupabasePublicEnvironment } from "@/lib/supabase/env";
import "@/features/billing/commerce.css";

export const metadata = { title: "Owner access", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function OwnerAccessPage({ searchParams }: {
  searchParams: Promise<{ next?: string }>;
}) {
  const next = (await searchParams).next === "/dashboard/owner/affiliates"
    ? "/dashboard/owner/affiliates"
    : "/dashboard/owner";
  const user = await requireUser(next);
  if (isOwnerUserId(user.id)) redirect(next);
  const projectHost = new URL(getSupabasePublicEnvironment().url).hostname;
  return (
    <main className="owner-console owner-access-page">
      <section className="owner-console-section" aria-labelledby="owner-access-title">
        <p className="sites-eyebrow">PRIVATE MANAGEMENT</p>
        <h1 id="owner-access-title">Owner access required</h1>
        <p role="alert">Your current account does not have owner permission. Your websites and account are unchanged.</p>
        <dl className="account-email-details">
          <dt>Signed in as</dt>
          <dd>{user.email ?? "Email unavailable"}</dd>
          <dt>Connected authentication project</dt>
          <dd>{projectHost}</dd>
        </dl>
        <p>If you are the platform owner, switch to your registered Google account. If the correct account is already selected, check the authentication project and server owner configuration.</p>
        <div className="owner-access-actions">
          <Link className="sites-primary-button" href={"/login?switch=1&next=" + encodeURIComponent(next)}>Switch Google account</Link>
          <Link className="sites-secondary-button" href="/dashboard">Back to My Sites</Link>
        </div>
      </section>
    </main>
  );
}
