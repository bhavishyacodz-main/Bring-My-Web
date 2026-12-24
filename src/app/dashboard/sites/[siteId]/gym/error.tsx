"use client";

import Link from "next/link";

export default function GymDashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  console.error("[gym-dashboard] route failed", { digest: error.digest });

  return (
    <main className="gym-shell" role="alert">
      <section className="gym-section gym-dashboard-recovery">
        <p className="gym-eyebrow">GYM MANAGER</p>
        <h1>We couldn’t load your Gym Manager</h1>
        <p>
          Your member, payment and renewal records have not been deleted. The dashboard
          could not verify the information it needs right now.
        </p>
        <div className="gym-actions">
          <button className="gym-button gym-button--primary" type="button" onClick={reset}>
            Try again
          </button>
          <Link className="gym-button gym-button--soft" href="/dashboard">
            Return to My Sites
          </Link>
        </div>
        <p className="gym-muted">
          If the problem continues, check your connection and Gym Manager access status.
        </p>
      </section>
    </main>
  );
}
