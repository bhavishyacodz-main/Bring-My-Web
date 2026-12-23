import type { Metadata } from "next";
import Link from "next/link";
import { getSafeNextPath } from "@/server/auth/safe-next-path";

export const metadata: Metadata = {
  title: "Sign-in temporarily unavailable",
  robots: { index: false, follow: false },
};

type AuthUnavailablePageProps = {
  searchParams: Promise<{ next?: string }>;
};

export default async function AuthUnavailablePage({ searchParams }: AuthUnavailablePageProps) {
  const { next } = await searchParams;
  const retryPath = getSafeNextPath(typeof next === "string" ? next : null, "https://bringmyweb.invalid");

  return (
    <main className="page-shell">
      <section className="auth-panel" aria-labelledby="auth-unavailable-title">
        <p className="eyebrow">BringMyWeb account</p>
        <h1 id="auth-unavailable-title">We could not verify your session</h1>
        <p className="auth-intro">
          The sign-in service or network is temporarily unavailable. This does not mean your account was signed out.
          Your saved website data remains in your account.
        </p>
        <p className="form-message form-error" role="status">
          Wait a moment, then retry. We will check your session again before asking you to sign in.
        </p>
        <Link className="primary-button" href={retryPath}>Retry session check</Link>
        <p className="auth-switch"><Link href="/">Back to BringMyWeb</Link></p>
      </section>
    </main>
  );
}
